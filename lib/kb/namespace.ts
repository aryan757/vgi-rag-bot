// A knowledge base maps to a Qdrant "namespace" — a value stored in each
// point's payload and filtered on every query. Combining the owner's user id
// with the KB id guarantees isolation both across users AND across a single
// user's own knowledge bases.
export function kbNamespace(userId: string, kbId: string): string {
  return `${userId}::${kbId}`;
}
