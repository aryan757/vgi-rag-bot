// Splits text into chunks of `maxTokens` approximate tokens
// with `overlapTokens` of overlap between consecutive chunks.
// Uses word-level splitting as a token approximation (1 token ≈ 0.75 words).

export function chunkText(
  text: string,
  maxTokens = 512,
  overlapTokens = 50
): string[] {
  // Approximate: 1 token ≈ 0.75 words, so max words = maxTokens * 0.75
  const maxWords = Math.floor(maxTokens * 0.75);
  const overlapWords = Math.floor(overlapTokens * 0.75);

  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < words.length) {
    const end = Math.min(start + maxWords, words.length);
    const chunk = words.slice(start, end).join(" ");
    if (chunk.trim()) {
      chunks.push(chunk.trim());
    }
    if (end === words.length) {
      break;
    }
    start += maxWords - overlapWords;
  }

  return chunks;
}
