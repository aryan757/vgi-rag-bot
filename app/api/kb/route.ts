import { desc, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { db } from "@/lib/db";
import { knowledgeBases } from "@/lib/db/schema";
import { checkKbQuota, getUserProfile } from "@/lib/saas/quota";

// GET — list the current user's knowledge bases (newest first).
export async function GET() {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const kbs = await db
    .select()
    .from(knowledgeBases)
    .where(eq(knowledgeBases.userId, session.user.id))
    .orderBy(desc(knowledgeBases.createdAt));

  return NextResponse.json(kbs);
}

// POST — create a new knowledge base { name }.
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  const { name } = await req.json().catch(() => ({ name: "" }));
  const trimmed = (name ?? "").toString().trim();
  if (!trimmed) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }

  // Ensure a profile row exists, then enforce the KB-count quota.
  await getUserProfile(userId, session.user.email);
  const quota = await checkKbQuota(userId);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: `You've reached the ${quota.limit} knowledge base limit on the Free plan. Upgrade to Pro for unlimited knowledge bases.`,
      },
      { status: 402 }
    );
  }

  const [kb] = await db
    .insert(knowledgeBases)
    .values({ userId, name: trimmed.slice(0, 80) })
    .returning();

  return NextResponse.json(kb);
}
