import { scrollNamespace } from "@/lib/qdrant/store";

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

// In-memory cache per namespace — pre-fetched from Qdrant.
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
  // Load chunks from Qdrant into cache if not already cached. We scroll the
  // namespace (up to 1000 points) and score BM25 over them in memory. For
  // larger corpora, move BM25 to Postgres full-text instead.
  if (!chunkCache.has(namespace)) {
    const points = await scrollNamespace(namespace, 1000);

    if (points.length === 0) {
      chunkCache.set(namespace, []);
      return [];
    }

    const chunks: CachedChunk[] = points.map((p) => ({
      id: String(p.id),
      text: (p.payload?.text as string) || "",
      metadata: p.payload || {},
      tokens: tokenize((p.payload?.text as string) || ""),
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
