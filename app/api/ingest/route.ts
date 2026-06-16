import { and, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { db } from "@/lib/db";
import { documents, knowledgeBases } from "@/lib/db/schema";
import { embedAndUpsert } from "@/lib/ingestion/embedder";
import { kbNamespace } from "@/lib/kb/namespace";
import { processDocument } from "@/lib/ingestion/processor";
import { checkDocQuota, incrementDocCount } from "@/lib/saas/quota";

export const maxDuration = 60; // Vercel function timeout in seconds

export async function POST(req: NextRequest) {
  // 1. Auth check (reject guests — uploading requires a real account)
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  // 2. Parse the upload (file + target knowledge base)
  const form = await req.formData();
  const file = form.get("file") as File | null;
  const kbId = (form.get("kbId") as string | null)?.trim() || "";
  if (!file) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }
  if (!kbId) {
    return NextResponse.json(
      { error: "No knowledge base selected" },
      { status: 400 }
    );
  }

  // 3. Verify the KB belongs to this user
  const kb = await db.query.knowledgeBases.findFirst({
    where: and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.userId, userId)),
  });
  if (!kb) {
    return NextResponse.json(
      { error: "Knowledge base not found" },
      { status: 404 }
    );
  }

  // 4. Per-KB document quota check
  const quota = await checkDocQuota(userId, kbId);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: `You've reached the ${quota.limit} document limit for this knowledge base. Upgrade to Pro for unlimited documents.`,
      },
      { status: 402 }
    );
  }

  // 5. Insert document row as 'processing'
  const [docRow] = await db
    .insert(documents)
    .values({
      userId,
      kbId,
      filename: file.name,
      fileType: file.type,
      fileSizeBytes: file.size,
      status: "processing",
    })
    .returning();

  const namespace = kbNamespace(userId, kbId);

  try {
    // 6. Process and embed into the KB's namespace
    const buffer = Buffer.from(await file.arrayBuffer());
    const chunks = await processDocument(buffer, file.name, file.type, userId);
    const count = await embedAndUpsert(chunks, namespace);

    // 7. Update document row as 'ready'
    await db
      .update(documents)
      .set({ status: "ready", chunkCount: count })
      .where(eq(documents.id, docRow.id));

    // 8. Increment doc counters (per-KB + account-wide)
    await incrementDocCount(userId, kbId);

    return NextResponse.json({ success: true, chunks: count, docId: docRow.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    // Mark document as errored
    await db
      .update(documents)
      .set({ status: "error", errorMessage: message })
      .where(eq(documents.id, docRow.id));

    return NextResponse.json(
      { error: `Processing failed: ${message}` },
      { status: 500 }
    );
  }
}
