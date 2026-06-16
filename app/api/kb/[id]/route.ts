import { Pinecone } from "@pinecone-database/pinecone";
import { and, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { db } from "@/lib/db";
import { documents, knowledgeBases, userProfiles } from "@/lib/db/schema";
import { kbNamespace } from "@/lib/kb/namespace";
import { invalidateCache } from "@/lib/rag/bm25Search";
import { getUserProfile } from "@/lib/saas/quota";

// DELETE — remove a knowledge base, all its documents, and its vectors.
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const { id: kbId } = await params;

  const kb = await db.query.knowledgeBases.findFirst({
    where: and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.userId, userId)),
  });
  if (!kb) {
    return NextResponse.json(
      { error: "Knowledge base not found" },
      { status: 404 }
    );
  }

  // Clear the whole Pinecone namespace for this KB.
  const namespace = kbNamespace(userId, kbId);
  try {
    const pinecone = new Pinecone({
      apiKey: process.env.PINECONE_API_KEY ?? "",
    });
    const index = pinecone.Index(process.env.PINECONE_INDEX ?? "vgi");
    await index.namespace(namespace).deleteAll();
  } catch {
    // Namespace may already be empty — non-fatal.
  }
  invalidateCache(namespace);

  // Remove DB rows and adjust the account-wide doc counter.
  await db.delete(documents).where(eq(documents.kbId, kbId));
  await db.delete(knowledgeBases).where(eq(knowledgeBases.id, kbId));

  const profile = await getUserProfile(userId);
  await db
    .update(userProfiles)
    .set({
      docCount: Math.max(0, profile.docCount - kb.docCount),
      updatedAt: new Date(),
    })
    .where(eq(userProfiles.id, userId));

  return NextResponse.json({ success: true });
}
