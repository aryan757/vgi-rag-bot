import { Pinecone } from "@pinecone-database/pinecone";
import OpenAI from "openai";

const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY ?? "" });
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
  // Embed the query
  const embeddingResponse = await openai.embeddings.create({
    model: process.env.EMBEDDING_MODEL || "text-embedding-3-large",
    input: query,
    dimensions: Number.parseInt(process.env.EMBEDDING_DIMENSIONS || "3072", 10),
  });
  const queryVector = embeddingResponse.data[0].embedding;

  // Query Pinecone (uses HNSW internally)
  const index = pinecone.Index(process.env.PINECONE_INDEX ?? "rag-index");
  const results = await index.namespace(namespace).query({
    vector: queryVector,
    topK,
    includeMetadata: true,
  });

  return (results.matches || []).map((match) => ({
    id: match.id,
    text: (match.metadata?.text as string) || "",
    score: match.score || 0,
    metadata: {
      source: (match.metadata?.source as string) || "",
      page: (match.metadata?.page as number) || 0,
      section: (match.metadata?.section as string) || "",
      type: (match.metadata?.type as string) || "text",
      namespace: (match.metadata?.namespace as string) || namespace,
    },
  }));
}
