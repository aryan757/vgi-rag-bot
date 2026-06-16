import { and, asc, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { db } from "@/lib/db";
import { quizQuestions, quizzes } from "@/lib/db/schema";

// GET — fetch one quiz with its questions. A completed quiz returns full
// answers + explanations for review; an unfinished quiz hides them so the user
// can take the test fairly.
export async function GET(
  _req: NextRequest,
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

  const questions = await db
    .select()
    .from(quizQuestions)
    .where(eq(quizQuestions.quizId, id))
    .orderBy(asc(quizQuestions.position));

  const reveal = quiz.status === "completed";

  return NextResponse.json({
    quiz: {
      id: quiz.id,
      title: quiz.title,
      kbName: quiz.kbName,
      difficulty: quiz.difficulty,
      numQuestions: quiz.numQuestions,
      score: quiz.score,
      status: quiz.status,
      createdAt: quiz.createdAt,
      completedAt: quiz.completedAt,
    },
    questions: questions.map((q) => ({
      position: q.position,
      question: q.question,
      options: q.options,
      userAnswerIndex: q.userAnswerIndex,
      ...(reveal
        ? { correctIndex: q.correctIndex, explanation: q.explanation }
        : {}),
    })),
  });
}
