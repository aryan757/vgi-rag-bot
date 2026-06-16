import { Pinecone } from "@pinecone-database/pinecone";

// Simple in-memory BM25 implementation.
// k1 and b are standard BM25 tuning parameters.
const k1 = 1.5;
const b = 0.75;

interface CachedChunk {
  id: string;
  text: string;
  metadata: Record<string, unknown>;
  tokens: string[];
}

// In-memory cache per namespace — pre-fetched from Pinecone.
const chunkCache: Map<string, CachedChunk[]> = new Map();

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

function computeBM25(
  query: string[],
  corpus: CachedChunk[]
): Array<{ id: string; score: number }> {
  const N = corpus.length;
  const avgDocLen = corpus.reduce((sum, d) => sum + d.tokens.length, 0) / N;

  // Document frequency per term
  const df: Map<string, number> = new Map();
  for (const doc of corpus) {
    const seen = new Set(doc.tokens);
    for (const term of seen) {
      df.set(term, (df.get(term) || 0) + 1);
    }
  }

  return corpus.map((doc) => {
    let score = 0;
    const docLen = doc.tokens.length;

    for (const term of query) {
      const tf = doc.tokens.filter((t) => t === term).length;
      if (tf === 0) {
        continue;
      }

      const termDf = df.get(term) || 0;
      const idf = Math.log((N - termDf + 0.5) / (termDf + 0.5) + 1);
      const numerator = tf * (k1 + 1);
      const denominator = tf + k1 * (1 - b + b * (docLen / avgDocLen));

      score += idf * (numerator / denominator);
    }

    return { id: doc.id, score };
  });
}

export interface BM25Result {
  id: string;
  text: string;
  score: number;
  metadata: Record<string, unknown>;
}

export async function bm25Search(
  query: string,
  namespace: string,
  topK = 20
): Promise<BM25Result[]> {
  // Load chunks from Pinecone into cache if not already cached.
  if (!chunkCache.has(namespace)) {
    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY ?? "" });
    const index = pinecone.Index(process.env.PINECONE_INDEX ?? "rag-index");

    // Pinecone has no cheap "list all" endpoint, so fetch a representative
    // sample by querying with a zero vector. For larger corpora, store chunks
    // in Postgres and run BM25 there instead.
    const stats = await index.describeIndexStats();
    const nsStats = stats.namespaces?.[namespace];
    const totalVectors = nsStats?.recordCount || 0;

    if (totalVectors === 0) {
      chunkCache.set(namespace, []);
      return [];
    }

    const zeroVector = new Array(
      Number.parseInt(process.env.EMBEDDING_DIMENSIONS || "3072", 10)
    ).fill(0);
    const response = await index.namespace(namespace).query({
      vector: zeroVector,
      topK: Math.min(totalVectors, 1000),
      includeMetadata: true,
    });

    const chunks: CachedChunk[] = (response.matches || []).map((m) => ({
      id: m.id,
      text: (m.metadata?.text as string) || "",
      metadata: m.metadata || {},
      tokens: tokenize((m.metadata?.text as string) || ""),
    }));

    chunkCache.set(namespace, chunks);
  }

  const corpus = chunkCache.get(namespace);
  if (!corpus || corpus.length === 0) {
    return [];
  }

  const queryTokens = tokenize(query);
  const scores = computeBM25(queryTokens, corpus);

  return scores
    .sort((x, y) => y.score - x.score)
    .slice(0, topK)
    .map((s) => {
      const chunk = corpus.find((c) => c.id === s.id);
      return {
        id: s.id,
        text: chunk?.text ?? "",
        score: s.score,
        metadata: chunk?.metadata ?? {},
      };
    });
}

// Call this after ingesting new docs to invalidate the cache.
export function invalidateCache(namespace: string) {
  chunkCache.delete(namespace);
}
