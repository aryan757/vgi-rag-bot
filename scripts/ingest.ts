import * as fs from "node:fs";
import * as path from "node:path";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

import { embedAndUpsert } from "../lib/ingestion/embedder";
import { processDocument } from "../lib/ingestion/processor";

const DOCS_DIR = "./docs";
const SUPPORTED = [".pdf", ".docx", ".txt", ".csv", ".png", ".jpg", ".jpeg"];

// Parse --namespace flag (defaults to 'default' — pass a user id for SaaS mode).
const args = process.argv.slice(2);
const namespaceArg = args.find((a) => a.startsWith("--namespace="));
const namespace = namespaceArg ? namespaceArg.split("=")[1] : "default";

async function main() {
  // biome-ignore lint/suspicious/noConsole: CLI script
  console.log(`\n🚀 Starting ingestion for namespace: ${namespace}\n`);

  if (!fs.existsSync(DOCS_DIR)) {
    // biome-ignore lint/suspicious/noConsole: CLI script
    console.error("❌ ./docs/ folder not found. Create it and add your files.");
    process.exit(1);
  }

  const files = fs
    .readdirSync(DOCS_DIR)
    .filter((f) => SUPPORTED.includes(path.extname(f).toLowerCase()));

  if (files.length === 0) {
    // biome-ignore lint/suspicious/noConsole: CLI script
    console.error("❌ No supported files found in ./docs/");
    // biome-ignore lint/suspicious/noConsole: CLI script
    console.log(`Supported types: ${SUPPORTED.join(", ")}`);
    process.exit(1);
  }

  const mimeMap: Record<string, string> = {
    pdf: "application/pdf",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    txt: "text/plain",
    csv: "text/csv",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
  };

  let totalChunks = 0;

  for (const file of files) {
    // biome-ignore lint/suspicious/noConsole: CLI script
    console.log(`📄 Processing: ${file}`);
    const filePath = path.join(DOCS_DIR, file);
    const buffer = fs.readFileSync(filePath);
    const ext = path.extname(file).toLowerCase().slice(1);

    const chunks = await processDocument(
      buffer,
      file,
      mimeMap[ext] || "",
      namespace
    );
    const count = await embedAndUpsert(chunks, namespace);
    totalChunks += count;

    // biome-ignore lint/suspicious/noConsole: CLI script
    console.log(`   ✓ ${file} → ${count} chunks ingested\n`);
  }

  // biome-ignore lint/suspicious/noConsole: CLI script
  console.log(
    `\n✅ Done! Total chunks in Pinecone [${namespace}]: ${totalChunks}`
  );
}

main().catch((err) => {
  // biome-ignore lint/suspicious/noConsole: CLI script
  console.error("❌ Ingestion failed:", err);
  process.exit(1);
});
