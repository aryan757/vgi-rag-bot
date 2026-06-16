import { and, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { db } from "@/lib/db";
import { knowledgeBases, quizQuestions, quizzes } from "@/lib/db/schema";
import { kbNamespace } from "@/lib/kb/namespace";
import { type Difficulty, generateMcqs } from "@/lib/mcq/generator";

export const maxDuration = 60;

const DIFFICULTIES = new Set<Difficulty>(["low", "medium", "high"]);

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  const body = await req.json().catch(() => ({}));
  const kbId = (body.kbId ?? "").toString();
  const count = Math.min(20, Math.max(1, Number.parseInt(body.count, 10) || 5));
  const difficulty: Difficulty = DIFFICULTIES.has(body.difficulty)
    ? body.difficulty
    : "medium";
  const context = (body.context ?? "").toString().slice(0, 500);

  if (!kbId) {
    return NextResponse.json(
      { error: "Select a knowledge base" },
      { status: 400 }
    );
  }

  const kb = await db.query.knowledgeBases.findFirst({
    where: and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.userId, userId)),
  });
  if (!kb) {
    return NextResponse.json(
      { error: "Knowledge base not found" },
      { status: 404 }
    );
  }

  let generated: Awaited<ReturnType<typeof generateMcqs>>;
  try {
    generated = await generateMcqs({
      namespace: kbNamespace(userId, kbId),
      count,
      difficulty,
      context,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "generation failed";
    return NextResponse.json(
      { error: `Failed to generate questions: ${message}` },
      { status: 500 }
    );
  }

  if (generated.length === 0) {
    return NextResponse.json(
      {
        error:
          "This knowledge base has no documents yet. Upload some files first.",
      },
      { status: 400 }
    );
  }

  const title = context.trim()
    ? `${kb.name}: ${context.trim().slice(0, 60)}`
    : `${kb.name} quiz`;

  const [quiz] = await db
    .insert(quizzes)
    .values({
      userId,
      kbId,
      kbName: kb.name,
      title,
      difficulty,
      context: context || null,
      numQuestions: generated.length,
      status: "ready",
    })
    .returning();

  await db.insert(quizQuestions).values(
    generated.map((q, i) => ({
      quizId: quiz.id,
      position: i,
      question: q.question,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
    }))
  );

  // Return the quiz WITHOUT correct answers — grading happens on submit.
  return NextResponse.json({
    quizId: quiz.id,
    title: quiz.title,
    difficulty,
    questions: generated.map((q, i) => ({
      position: i,
      question: q.question,
      options: q.options,
    })),
  });
}
