import OpenAI from "openai";
import { searchPoints } from "@/lib/qdrant/store";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export interface SearchResult {
  id: string;
  text: string;
  score: number;
  metadata: {
    source: string;
    page: number;
    section: string;
    type: string;
    namespace: string;
  };
}

export async function vectorSearch(
  query: string,
  namespace: string,
  topK = 20
): Promise<SearchResult[]> {
  // Embed the query.
  const embeddingResponse = await openai.embeddings.create({
    model: process.env.EMBEDDING_MODEL || "text-embedding-3-large",
    input: query,
    dimensions: Number.parseInt(process.env.EMBEDDING_DIMENSIONS || "1024", 10),
  });
  const queryVector = embeddingResponse.data[0].embedding;

  // Vector (HNSW) search in Qdrant, scoped to this namespace.
  const hits = await searchPoints(namespace, queryVector, topK);

  return hits.map((hit) => {
    const meta = hit.payload;
    return {
      id: String(hit.id),
      text: (meta.text as string) || "",
      score: hit.score,
      metadata: {
        source: (meta.source as string) || "",
        page: (meta.page as number) || 0,
        section: (meta.section as string) || "",
        type: (meta.type as string) || "text",
        namespace: (meta.namespace as string) || namespace,
      },
    };
  });
}
