import { and, asc, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { db } from "@/lib/db";
import { quizQuestions, quizzes } from "@/lib/db/schema";

// POST — submit answers and grade the quiz.
// Body: { answers: { [position: number]: number } } (selected option index).
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;

  const quiz = await db.query.quizzes.findFirst({
    where: and(eq(quizzes.id, id), eq(quizzes.userId, session.user.id)),
  });
  if (!quiz) {
    return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  }
  if (quiz.status === "completed") {
    return NextResponse.json(
      { error: "This quiz has already been submitted" },
      { status: 409 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const answers: Record<string, number> = body.answers ?? {};

  const questions = await db
    .select()
    .from(quizQuestions)
    .where(eq(quizQuestions.quizId, id))
    .orderBy(asc(quizQuestions.position));

  let score = 0;
  for (const q of questions) {
    const picked = answers[String(q.position)];
    const userAnswerIndex =
      typeof picked === "number" && picked >= 0 && picked <= 3 ? picked : null;
    if (userAnswerIndex === q.correctIndex) {
      score += 1;
    }
    await db
      .update(quizQuestions)
      .set({ userAnswerIndex })
      .where(eq(quizQuestions.id, q.id));
  }

  await db
    .update(quizzes)
    .set({ score, status: "completed", completedAt: new Date() })
    .where(eq(quizzes.id, id));

  return NextResponse.json({
    score,
    total: questions.length,
    results: questions.map((q) => ({
      position: q.position,
      question: q.question,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      userAnswerIndex:
        typeof answers[String(q.position)] === "number"
          ? answers[String(q.position)]
          : null,
    })),
  });
}
