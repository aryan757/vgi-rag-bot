// End-to-end smoke test for the multi-KB + MCQ pipeline.
// Creates a temp knowledge base, ingests a file into its namespace, generates
// MCQs from it, then cleans everything up.
// Run: node --env-file=.env.local --import tsx scripts/smoke-mcq.ts <userId> <filePath>
import * as fs from "node:fs";
import * as path from "node:path";
import { Pinecone } from "@pinecone-database/pinecone";
import postgres from "postgres";
import { embedAndUpsert } from "../lib/ingestion/embedder";
import { processDocument } from "../lib/ingestion/processor";
import { kbNamespace } from "../lib/kb/namespace";
import { generateMcqs } from "../lib/mcq/generator";

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".csv": "text/csv",
};

async function main() {
  const [userId, filePath] = process.argv.slice(2);
  if (!(userId && filePath)) {
    console.error("Usage: smoke-mcq <userId> <filePath>");
    process.exit(1);
  }

  const sql = postgres(process.env.POSTGRES_URL ?? "");
  await sql`insert into user_profiles (id, email) values (${userId}, '') on conflict (id) do nothing`;

  // 1. Create a temp KB.
  const [kb] = await sql`
    insert into knowledge_bases (user_id, name) values (${userId}, 'Smoke Test KB')
    returning id`;
  const kbId = kb.id as string;
  const namespace = kbNamespace(userId, kbId);
  console.log(`✓ created KB ${kbId} (namespace ${namespace})`);

  // 2. Ingest the file into the KB namespace.
  const buffer = fs.readFileSync(filePath);
  const filename = path.basename(filePath);
  const mime = MIME[path.extname(filePath).toLowerCase()] || "application/pdf";
  const chunks = await processDocument(buffer, filename, mime, userId);
  const count = await embedAndUpsert(chunks, namespace);
  console.log(`✓ ingested "${filename}" → ${count} chunks`);

  // 3. Generate MCQs.
  console.log("· generating 3 medium MCQs…");
  const questions = await generateMcqs({
    namespace,
    count: 3,
    difficulty: "medium",
    context: "",
  });
  console.log(`✓ generated ${questions.length} questions:\n`);
  for (const [i, q] of questions.entries()) {
    console.log(`Q${i + 1}. ${q.question}`);
    q.options.forEach((o, oi) =>
      console.log(`   ${oi === q.correctIndex ? "✓" : " "} ${o}`)
    );
    console.log("");
  }

  // 4. Cleanup.
  const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY ?? "" });
  await pc
    .Index(process.env.PINECONE_INDEX ?? "vgi")
    .namespace(namespace)
    .deleteAll()
    .catch(() => {});
  await sql`delete from knowledge_bases where id=${kbId}`;
  console.log("✓ cleaned up temp KB + vectors");

  await sql.end();
  process.exit(0);
}

main().catch((e) => {
  console.error("smoke-mcq failed:", e);
  process.exit(1);
});
