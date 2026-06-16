import { Pinecone } from "@pinecone-database/pinecone";
import OpenAI from "openai";
import { invalidateCache } from "@/lib/rag/bm25Search";
import type { Chunk } from "./processor";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY ?? "" });

const BATCH_SIZE = 100;
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "text-embedding-3-large";
const EMBEDDING_DIMENSIONS = Number.parseInt(
  process.env.EMBEDDING_DIMENSIONS || "3072",
  10
);

export async function embedAndUpsert(
  chunks: Chunk[],
  namespace: string
): Promise<number> {
  if (chunks.length === 0) {
    return 0;
  }

  const index = pinecone.Index(process.env.PINECONE_INDEX ?? "rag-index");

  let total = 0;

  // Process in batches to stay within rate limits
  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const texts = batch.map((c) => c.text);

    // Generate embeddings for the batch
    const embeddingResponse = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: texts,
      dimensions: EMBEDDING_DIMENSIONS,
    });

    // Build Pinecone vectors
    const vectors = embeddingResponse.data.map((e, idx) => ({
      id: `${batch[idx].metadata.source}-${batch[idx].metadata.page}-${i + idx}`,
      values: e.embedding,
      metadata: {
        text: batch[idx].text,
        ...batch[idx].metadata,
      },
    }));

    // Upsert to the correct namespace (Pinecone v7 takes { records }).
    await index.namespace(namespace).upsert({ records: vectors });
    total += vectors.length;

    // biome-ignore lint/suspicious/noConsole: server-side ingestion progress log
    console.log(
      `✓ Upserted batch ${Math.floor(i / BATCH_SIZE) + 1} — ${total} chunks total`
    );
  }

  // New vectors landed — drop the BM25 in-memory cache for this namespace so
  // the next keyword search re-fetches the full corpus.
  invalidateCache(namespace);

  return total;
}
