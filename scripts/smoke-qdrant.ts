// Qdrant connectivity + isolation smoke test (no OpenAI needed).
// Upserts synthetic vectors into two namespaces, verifies search is scoped to
// one namespace, that scroll works, and that deletes clean up.
// Run: node --env-file=.env.local --import tsx scripts/smoke-qdrant.ts
import { randomUUID } from "node:crypto";
import {
  deleteNamespace,
  scrollNamespace,
  searchPoints,
  upsertPoints,
} from "../lib/qdrant/store";

const DIM = Number.parseInt(process.env.EMBEDDING_DIMENSIONS || "1024", 10);
const NS_A = "__smoke_ns_A__";
const NS_B = "__smoke_ns_B__";

function vec(seed: number): number[] {
  return Array.from({ length: DIM }, (_, i) => Math.sin(seed + i) * 0.5);
}

async function main() {
  // 1. Upsert: 3 points into A, 2 into B.
  const aVecs = [vec(1), vec(2), vec(3)];
  await upsertPoints(
    aVecs.map((v, i) => ({
      id: randomUUID(),
      vector: v,
      payload: { text: `A doc ${i}`, source: "a.pdf", page: i, namespace: NS_A },
    }))
  );
  await upsertPoints(
    [vec(50), vec(51)].map((v, i) => ({
      id: randomUUID(),
      vector: v,
      payload: { text: `B doc ${i}`, source: "b.pdf", page: i, namespace: NS_B },
    }))
  );
  console.log("✓ upserted 3 points into A, 2 into B");

  // 2. Search A with one of A's vectors — results must all be from A.
  const hits = await searchPoints(NS_A, aVecs[0], 10);
  const allFromA = hits.every((h) => h.payload.namespace === NS_A);
  console.log(
    `✓ search A returned ${hits.length} hits, all scoped to A: ${allFromA}`
  );
  if (!allFromA || hits.length !== 3) {
    throw new Error("isolation/scoping failed");
  }

  // 3. Scroll A — should see exactly 3.
  const scrolled = await scrollNamespace(NS_A, 100);
  console.log(`✓ scroll A returned ${scrolled.length} points`);
  if (scrolled.length !== 3) {
    throw new Error("scroll count mismatch");
  }

  // 4. Cleanup both namespaces.
  await deleteNamespace(NS_A);
  await deleteNamespace(NS_B);
  const after = await scrollNamespace(NS_A, 100);
  console.log(`✓ after delete, A has ${after.length} points`);
  if (after.length !== 0) {
    throw new Error("delete failed");
  }

  console.log("\n✅ Qdrant migration verified (upsert / search / scroll / delete / isolation)");
  process.exit(0);
}

main().catch((e) => {
  console.error("QDRANT SMOKE FAILED:", e);
  process.exit(1);
});
