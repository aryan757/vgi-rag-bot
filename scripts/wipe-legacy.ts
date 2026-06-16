// One-off: wipe the legacy single-namespace data before migrating to the
// multi-knowledge-base model. Deletes every `documents` row, resets doc
// counters, and clears each legacy Pinecone namespace (namespace == userId).
// Run: node --env-file=.env.local --import tsx scripts/wipe-legacy.ts
import { Pinecone } from "@pinecone-database/pinecone";
import postgres from "postgres";

async function main() {
  const sql = postgres(process.env.POSTGRES_URL ?? "");

  // Collect the legacy namespaces (one per user who had documents).
  const rows =
    await sql`select distinct user_id from documents`.catch(() => []);
  const legacyNamespaces = rows.map((r) => r.user_id as string);

  // Clear Pinecone namespaces (deleteAll on an empty/missing ns is a no-op).
  if (process.env.PINECONE_API_KEY) {
    const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    const index = pc.Index(process.env.PINECONE_INDEX ?? "vgi");
    for (const ns of legacyNamespaces) {
      try {
        await index.namespace(ns).deleteAll();
        // biome-ignore lint/suspicious/noConsole: CLI script
        console.log(`✓ cleared Pinecone namespace ${ns}`);
      } catch {
        // biome-ignore lint/suspicious/noConsole: CLI script
        console.log(`· namespace ${ns} already empty`);
      }
    }
  }

  // Wipe document rows and reset counters so the kb_id NOT NULL migration applies.
  await sql`delete from documents`;
  await sql`update user_profiles set doc_count = 0`;

  // biome-ignore lint/suspicious/noConsole: CLI script
  console.log(`✓ wiped documents and reset doc counts`);
  await sql.end();
  process.exit(0);
}

main().catch((e) => {
  // biome-ignore lint/suspicious/noConsole: CLI script
  console.error("wipe-legacy failed:", e);
  process.exit(1);
});
