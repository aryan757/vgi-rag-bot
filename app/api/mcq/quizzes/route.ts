import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { db } from "@/lib/db";
import { quizzes } from "@/lib/db/schema";

// GET — list the current user's quizzes (newest first).
export async function GET() {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await db
    .select()
    .from(quizzes)
    .where(eq(quizzes.userId, session.user.id))
    .orderBy(desc(quizzes.createdAt));

  return NextResponse.json(rows);
}
