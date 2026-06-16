// Reciprocal Rank Fusion
// Merges multiple ranked lists into a single ranked list.
// Standard constant k=60 balances precision vs recall.

export interface RankedResult {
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

interface RankList {
  id: string;
  text: string;
  metadata: Record<string, unknown>;
}

export function reciprocalRankFusion(
  lists: RankList[][],
  k = 60,
  topK = 10
): RankedResult[] {
  const scores: Map<string, number> = new Map();
  const docs: Map<string, RankList> = new Map();

  for (const list of lists) {
    list.forEach((item, rank) => {
      const current = scores.get(item.id) || 0;
      scores.set(item.id, current + 1 / (k + rank + 1));
      if (!docs.has(item.id)) {
        docs.set(item.id, item);
      }
    });
  }

  return Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, topK)
    .map(([id, score]) => {
      const doc = docs.get(id) as RankList;
      const meta = doc.metadata;
      return {
        id,
        text: doc.text,
        score,
        metadata: {
          source: (meta.source as string) || "",
          page: (meta.page as number) || 0,
          section: (meta.section as string) || "",
          type: (meta.type as string) || "text",
          namespace: (meta.namespace as string) || "",
        },
      };
    });
}
