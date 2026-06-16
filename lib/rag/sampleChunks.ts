import { Pinecone } from "@pinecone-database/pinecone";

export interface SampledChunk {
  text: string;
  source: string;
  page: number;
}

/**
 * Fetch a representative sample of chunks from a namespace. Used by the MCQ
 * generator to gather source material from a whole knowledge base.
 *
 * Pinecone has no cheap "list all", so we query with a zero vector (every
 * record scores equally) and take up to `limit` matches. For large corpora
 * this is a sample, not the full set — good enough to seed question generation.
 */
export async function sampleNamespaceChunks(
  namespace: string,
  limit = 40
): Promise<SampledChunk[]> {
  const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY ?? "" });
  const index = pinecone.Index(process.env.PINECONE_INDEX ?? "vgi");

  const stats = await index.describeIndexStats();
  const total = stats.namespaces?.[namespace]?.recordCount || 0;
  if (total === 0) {
    return [];
  }

  const zeroVector = new Array(
    Number.parseInt(process.env.EMBEDDING_DIMENSIONS || "1024", 10)
  ).fill(0);

  const res = await index.namespace(namespace).query({
    vector: zeroVector,
    topK: Math.min(total, limit),
    includeMetadata: true,
  });

  return (res.matches || []).map((m) => ({
    text: (m.metadata?.text as string) || "",
    source: (m.metadata?.source as string) || "document",
    page: (m.metadata?.page as number) ?? 0,
  }));
}
