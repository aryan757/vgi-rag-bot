// @types/pdf-parse only declares the package root, but we import the internal
// lib entry to avoid pdf-parse@1's debug code that runs on the bare import.
declare module "pdf-parse/lib/pdf-parse.js" {
  interface PDFInfo {
    [key: string]: unknown;
  }
  interface PDFParseResult {
    numpages: number;
    numrender: number;
    info: PDFInfo;
    metadata: unknown;
    text: string;
    version: string;
  }
  interface PDFParseOptions {
    pagerender?: (pageData: unknown) => string | Promise<string>;
    max?: number;
    version?: string;
  }
  function pdfParse(
    dataBuffer: Buffer,
    options?: PDFParseOptions
  ): Promise<PDFParseResult>;
  export default pdfParse;
}
