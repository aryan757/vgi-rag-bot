import { bm25Search } from "./bm25Search";
import { type RankedResult, reciprocalRankFusion } from "./rrf";
import { vectorSearch } from "./vectorSearch";

export async function hybridRetrieve(
  query: string,
  namespace: string,
  topK = 10
): Promise<RankedResult[]> {
  // Run vector and BM25 search in parallel. Either can fail independently
  // (e.g. empty namespace) without sinking the whole retrieval.
  const [vectorResults, bm25Results] = await Promise.all([
    vectorSearch(query, namespace, 20).catch(() => []),
    bm25Search(query, namespace, 20).catch(() => []),
  ]);

  // Merge with Reciprocal Rank Fusion
  return reciprocalRankFusion([vectorResults, bm25Results], 60, topK);
}
