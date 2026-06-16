import { and, desc, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { db } from "@/lib/db";
import { documents } from "@/lib/db/schema";

// GET /api/documents?kbId=... — list documents in one knowledge base.
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const kbId = req.nextUrl.searchParams.get("kbId");
  if (!kbId) {
    return NextResponse.json({ error: "kbId is required" }, { status: 400 });
  }

  const docs = await db
    .select()
    .from(documents)
    .where(
      and(eq(documents.userId, session.user.id), eq(documents.kbId, kbId))
    )
    .orderBy(desc(documents.uploadedAt));

  return NextResponse.json(docs);
}
