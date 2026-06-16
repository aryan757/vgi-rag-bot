// One-off admin ingest: loads a file into a specific user's knowledge base,
// replicating /api/ingest (DB row + Pinecone upsert + doc count) without auth.
// Talks to Postgres directly to avoid the `server-only` guard in @/lib/db.
// Usage: node --env-file=.env.local --import tsx scripts/admin-ingest.ts <userId> <filePath> [email]
import * as fs from "node:fs";
import * as path from "node:path";
import postgres from "postgres";
import { embedAndUpsert } from "../lib/ingestion/embedder";
import { processDocument } from "../lib/ingestion/processor";

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

async function main() {
  const [userId, filePath, email] = process.argv.slice(2);
  if (!(userId && filePath)) {
    console.error("Usage: admin-ingest <userId> <filePath> [email]");
    process.exit(1);
  }

  const sql = postgres(process.env.POSTGRES_URL ?? "");

  // Ensure a profile exists.
  await sql`
    insert into user_profiles (id, email) values (${userId}, ${email ?? ""})
    on conflict (id) do nothing`;

  const buffer = fs.readFileSync(filePath);
  const filename = path.basename(filePath);
  const mime = MIME[path.extname(filePath).toLowerCase()] || "";

  const [row] = await sql`
    insert into documents (user_id, filename, file_type, file_size_bytes, status)
    values (${userId}, ${filename}, ${mime}, ${buffer.length}, 'processing')
    returning id`;

  const chunks = await processDocument(buffer, filename, mime, userId);
  const count = await embedAndUpsert(chunks, userId);

  await sql`update documents set status='ready', chunk_count=${count} where id=${row.id}`;
  await sql`update user_profiles set doc_count = doc_count + 1, updated_at = now() where id=${userId}`;

  console.log(`✓ Ingested "${filename}" → ${count} chunks for user ${userId}`);
  await sql.end();
  process.exit(0);
}

main().catch((e) => {
  console.error("admin-ingest failed:", e);
  process.exit(1);
});
