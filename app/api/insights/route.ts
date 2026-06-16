import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { db } from "@/lib/db";
import { quizzes } from "@/lib/db/schema";

// GET — aggregated quiz performance for the current user.
export async function GET() {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const completed = await db
    .select()
    .from(quizzes)
    .where(
      and(eq(quizzes.userId, session.user.id), eq(quizzes.status, "completed"))
    )
    .orderBy(desc(quizzes.completedAt));

  const totalQuizzes = completed.length;
  const totalQuestions = completed.reduce((s, q) => s + q.numQuestions, 0);
  const totalCorrect = completed.reduce((s, q) => s + (q.score ?? 0), 0);
  const averagePercent =
    totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

  // Progress trend: oldest → newest, percentage per quiz.
  const trend = [...completed]
    .reverse()
    .map((q) => ({
      id: q.id,
      title: q.title,
      percent: q.numQuestions
        ? Math.round(((q.score ?? 0) / q.numQuestions) * 100)
        : 0,
      completedAt: q.completedAt,
    }));

  return NextResponse.json({
    totals: { totalQuizzes, totalQuestions, totalCorrect, averagePercent },
    trend,
    quizzes: completed.map((q) => ({
      id: q.id,
      title: q.title,
      kbName: q.kbName,
      difficulty: q.difficulty,
      score: q.score,
      numQuestions: q.numQuestions,
      percent: q.numQuestions
        ? Math.round(((q.score ?? 0) / q.numQuestions) * 100)
        : 0,
      completedAt: q.completedAt,
    })),
  });
}
