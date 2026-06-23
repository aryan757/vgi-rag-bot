import { randomUUID } from "node:crypto";
import OpenAI from "openai";
import { type QdrantPoint, upsertPoints } from "@/lib/qdrant/store";
import { invalidateCache } from "@/lib/rag/bm25Search";
import type { Chunk } from "./processor";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const BATCH_SIZE = 100;
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "text-embedding-3-large";
const EMBEDDING_DIMENSIONS = Number.parseInt(
  process.env.EMBEDDING_DIMENSIONS || "1024",
  10
);

export async function embedAndUpsert(
  chunks: Chunk[],
  namespace: string
): Promise<number> {
  if (chunks.length === 0) {
    return 0;
  }

  let total = 0;

  // Process in batches to stay within embedding rate limits.
  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const texts = batch.map((c) => c.text);

    const embeddingResponse = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: texts,
      dimensions: EMBEDDING_DIMENSIONS,
    });

    // Build Qdrant points. The `namespace` payload field scopes every read to
    // this knowledge base (multi-tenant isolation).
    const points: QdrantPoint[] = embeddingResponse.data.map((e, idx) => ({
      id: randomUUID(),
      vector: e.embedding,
      payload: {
        text: batch[idx].text,
        ...batch[idx].metadata,
        namespace,
      },
    }));

    await upsertPoints(points);
    total += points.length;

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
