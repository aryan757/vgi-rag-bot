import { scrollNamespace } from "@/lib/qdrant/store";

export interface SampledChunk {
  text: string;
  source: string;
  page: number;
}

/**
 * Fetch a representative sample of chunks from a namespace. Used by the MCQ
 * generator to gather source material from a whole knowledge base. Scrolls up
 * to `limit` points; for large corpora this is a sample, not the full set.
 */
export async function sampleNamespaceChunks(
  namespace: string,
  limit = 40
): Promise<SampledChunk[]> {
  const points = await scrollNamespace(namespace, limit);

  return points.map((p) => ({
    text: (p.payload?.text as string) || "",
    source: (p.payload?.source as string) || "document",
    page: (p.payload?.page as number) ?? 0,
  }));
}
