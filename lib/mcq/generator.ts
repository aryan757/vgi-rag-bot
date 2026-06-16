import { generateObject } from "ai";
import { z } from "zod";
import { getLanguageModel } from "@/lib/ai/providers";
import { sampleNamespaceChunks } from "@/lib/rag/sampleChunks";

export type Difficulty = "low" | "medium" | "high";

export interface GeneratedQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const questionSchema = z.object({
  question: z.string().describe("The question stem"),
  options: z
    .array(z.string())
    .length(4)
    .describe("Exactly four answer choices"),
  correctIndex: z
    .number()
    .int()
    .min(0)
    .max(3)
    .describe("Index (0-3) of the correct option"),
  explanation: z
    .string()
    .describe("Why the correct answer is right, citing the source material"),
});

const quizSchema = z.object({
  questions: z.array(questionSchema),
});

const DIFFICULTY_GUIDANCE: Record<Difficulty, string> = {
  low: "Easy recall questions testing basic facts and definitions stated directly in the material.",
  medium:
    "Moderate questions requiring understanding and the ability to connect a couple of ideas from the material.",
  high: "Challenging questions requiring analysis, inference, or applying concepts from the material to new situations.",
};

/**
 * Generate MCQs from a knowledge base namespace. Returns an empty array if the
 * KB has no content. Throws if the model fails.
 */
export async function generateMcqs(opts: {
  namespace: string;
  count: number;
  difficulty: Difficulty;
  context?: string | null;
}): Promise<GeneratedQuestion[]> {
  const { namespace, count, difficulty, context } = opts;

  const chunks = await sampleNamespaceChunks(namespace, 50);
  if (chunks.length === 0) {
    return [];
  }

  const sourceText = chunks
    .map((c, i) => `[Source ${i + 1} — ${c.source} p.${c.page}]\n${c.text}`)
    .join("\n\n")
    .slice(0, 24_000); // keep the prompt within a safe size

  const focus = context?.trim()
    ? `The user wants the questions focused on: "${context.trim()}". Prioritise material relevant to this.`
    : "Cover a representative spread of the material.";

  const { object } = await generateObject({
    model: getLanguageModel("gpt-4o"),
    schema: quizSchema,
    prompt: `You are an expert exam writer. Using ONLY the source material below, write exactly ${count} multiple-choice questions.

Difficulty: ${difficulty.toUpperCase()} — ${DIFFICULTY_GUIDANCE[difficulty]}
${focus}

Rules:
- Each question has exactly 4 options with exactly one correct answer.
- Do not write questions that cannot be answered from the source material.
- Vary the position of the correct answer across questions.
- Keep options plausible and similar in length.
- The explanation must justify the correct answer based on the material.

=== SOURCE MATERIAL ===
${sourceText}
=======================`,
  });

  // Defensive: clamp to the requested count and validate correctIndex range.
  return object.questions
    .filter(
      (q) =>
        q.options.length === 4 && q.correctIndex >= 0 && q.correctIndex <= 3
    )
    .slice(0, count);
}
