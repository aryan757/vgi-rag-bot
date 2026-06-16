import * as fs from "node:fs";
import * as path from "node:path";
import { Pinecone } from "@pinecone-database/pinecone";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

import { embedAndUpsert } from "../lib/ingestion/embedder";
import { processDocument } from "../lib/ingestion/processor";
import { hybridRetrieve } from "../lib/rag/retriever";

const NS = "__smoketest__";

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
  // Optional: pass a file path as argv[2] and a question as argv[3].
  const filePath = process.argv[2];
  const question =
    process.argv[3] || "How much does the Pro plan cost?";

  let buffer: Buffer;
  let filename: string;
  let mime: string;

  if (filePath) {
    buffer = fs.readFileSync(filePath);
    filename = path.basename(filePath);
    mime = MIME[path.extname(filePath).toLowerCase()] || "";
    console.log(`source: ${filename} (${buffer.length} bytes, ${mime})`);
  } else {
    const text =
      "VGI Doc Inspector is a document Q&A tool. The capital of France is Paris. " +
      "Our refund policy allows returns within 30 days of purchase. " +
      "Pricing: the Pro plan costs $29 per month and includes unlimited documents.";
    buffer = Buffer.from(text, "utf-8");
    filename = "smoke.txt";
    mime = "text/plain";
  }

  const chunks = await processDocument(buffer, filename, mime, NS);
  console.log("chunks produced:", chunks.length);

  const upserted = await embedAndUpsert(chunks, NS);
  console.log("vectors upserted:", upserted);

  // Pinecone serverless is eventually consistent — give it a moment.
  await new Promise((r) => setTimeout(r, 6000));

  console.log(`question: ${question}`);
  const results = await hybridRetrieve(question, NS, 3);
  console.log("retrieved:");
  for (const r of results) {
    console.log(
      `  [${r.score.toFixed(3)}] (p${r.metadata.page}) ${r.text.slice(0, 100)}`
    );
  }

  // Cleanup
  const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY ?? "" });
  try {
    await pc.Index(process.env.PINECONE_INDEX ?? "").namespace(NS).deleteAll();
    console.log(`cleaned up namespace "${NS}"`);
  } catch (e) {
    console.log("cleanup skipped:", (e as Error).message);
  }
}

main().catch((e) => {
  console.error("SMOKE FAILED:", e);
  process.exit(1);
});
