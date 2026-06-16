// Import from the lib entrypoint directly: the package's index.js runs debug
// code (reading a bundled test PDF) when `module.parent` is falsy, which throws
// under Next's bundler. The lib path skips that.
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import mammoth from "mammoth";
import { caption } from "./captioner";
import { chunkText } from "./chunker";

export interface Chunk {
  text: string;
  metadata: {
    source: string;
    page: number;
    section: string;
    type: "text" | "image" | "table";
    namespace: string;
  };
}

export async function processDocument(
  buffer: Buffer,
  filename: string,
  mimeType: string,
  namespace = "default"
): Promise<Chunk[]> {
  const ext = filename.split(".").pop()?.toLowerCase();
  const chunks: Chunk[] = [];

  if (ext === "pdf" || mimeType === "application/pdf") {
    const pdf = await pdfParse(buffer);

    // Split by page (pdf-parse inserts form-feed characters between pages)
    const pages = pdf.text.split(/\f/).filter(Boolean);
    const pageList = pages.length > 0 ? pages : [pdf.text];

    for (let i = 0; i < pageList.length; i++) {
      const pageText = pageList[i].trim();
      if (!pageText) {
        continue;
      }

      // Detect and convert tables (simple heuristic: lines with multiple spaces/tabs)
      const tablePattern = /(\S+\s{2,}\S+\s{2,}\S+.+\n){2,}/g;
      const processed = pageText.replace(tablePattern, (match: string) =>
        convertTableToMarkdown(match)
      );

      const textChunks = chunkText(processed, 512, 50);
      for (const chunk of textChunks) {
        chunks.push({
          text: chunk,
          metadata: {
            source: filename,
            page: i + 1,
            section: extractHeading(pageText),
            type: "text",
            namespace,
          },
        });
      }
    }
  } else if (ext === "docx" || mimeType?.includes("wordprocessingml")) {
    const result = await mammoth.extractRawText({ buffer });
    const textChunks = chunkText(result.value, 512, 50);
    for (let i = 0; i < textChunks.length; i++) {
      chunks.push({
        text: textChunks[i],
        metadata: {
          source: filename,
          page: i + 1,
          section: "",
          type: "text",
          namespace,
        },
      });
    }
  } else if (["png", "jpg", "jpeg", "webp"].includes(ext || "")) {
    const base64 = buffer.toString("base64");
    const imageCaption = await caption(base64, mimeType || "image/png");
    chunks.push({
      text: `[Image from ${filename}]: ${imageCaption}`,
      metadata: {
        source: filename,
        page: 1,
        section: "image",
        type: "image",
        namespace,
      },
    });
  } else if (ext === "txt") {
    const text = buffer.toString("utf-8");
    const textChunks = chunkText(text, 512, 50);
    for (let i = 0; i < textChunks.length; i++) {
      chunks.push({
        text: textChunks[i],
        metadata: {
          source: filename,
          page: i + 1,
          section: "",
          type: "text",
          namespace,
        },
      });
    }
  } else if (ext === "csv") {
    const csv = buffer.toString("utf-8");
    const markdown = csvToMarkdown(csv);
    const textChunks = chunkText(markdown, 512, 50);
    for (let i = 0; i < textChunks.length; i++) {
      chunks.push({
        text: textChunks[i],
        metadata: {
          source: filename,
          page: i + 1,
          section: "table",
          type: "table",
          namespace,
        },
      });
    }
  } else {
    throw new Error(
      `Unsupported file type: ${ext || mimeType}. Supported: pdf, docx, txt, csv, png, jpg, jpeg, webp.`
    );
  }

  return chunks;
}

function extractHeading(text: string): string {
  const firstLine = text.split("\n")[0].trim();
  return firstLine.length > 60 ? `${firstLine.slice(0, 60)}...` : firstLine;
}

function convertTableToMarkdown(tableText: string): string {
  const rows = tableText.trim().split("\n");
  if (rows.length < 2) {
    return tableText;
  }
  const header = rows[0].split(/\s{2,}/).filter(Boolean);
  const separator = header.map(() => "---").join(" | ");
  const mdRows = rows
    .slice(1)
    .map((r) => r.split(/\s{2,}/).filter(Boolean).join(" | "));
  return `| ${header.join(" | ")} |\n| ${separator} |\n${mdRows
    .map((r) => `| ${r} |`)
    .join("\n")}\n`;
}

function csvToMarkdown(csv: string): string {
  const rows = csv
    .trim()
    .split("\n")
    .map((r) => r.split(",").map((c) => c.trim()));
  if (rows.length < 1) {
    return csv;
  }
  const header = rows[0];
  const separator = header.map(() => "---");
  const body = rows.slice(1);
  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${separator.join(" | ")} |`,
    ...body.map((r) => `| ${r.join(" | ")} |`),
  ];
  return lines.join("\n");
}
