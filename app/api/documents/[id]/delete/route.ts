import { Pinecone } from "@pinecone-database/pinecone";
import { and, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { db } from "@/lib/db";
import { documents } from "@/lib/db/schema";
import { invalidateCache } from "@/lib/rag/bm25Search";
import { decrementDocCount } from "@/lib/saas/quota";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;
  const { id } = await params;

  // Find the document — ensure it belongs to this user.
  const doc = await db.query.documents.findFirst({
    where: and(eq(documents.id, id), eq(documents.userId, userId)),
  });

  if (!doc) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  // Delete from Pinecone (filter by source filename in metadata).
  const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY ?? "" });
  const index = pinecone.Index(process.env.PINECONE_INDEX ?? "rag-index");
  await index.namespace(userId).deleteMany({
    filter: { source: { $eq: doc.filename } },
  });

  // Delete from database.
  await db.delete(documents).where(eq(documents.id, id));

  // Update user doc count and drop the stale BM25 cache.
  await decrementDocCount(userId);
  invalidateCache(userId);

  return NextResponse.json({ success: true });
}
