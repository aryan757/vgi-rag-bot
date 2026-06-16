import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { db } from "@/lib/db";
import { documents } from "@/lib/db/schema";
import { embedAndUpsert } from "@/lib/ingestion/embedder";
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

  // 2. Quota check
  const quota = await checkDocQuota(userId);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: `You've reached the ${quota.limit} document limit. Upgrade to Pro for unlimited documents.`,
      },
      { status: 402 }
    );
  }

  // 3. Parse file
  const form = await req.formData();
  const file = form.get("file") as File | null;
  if (!file) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  // 4. Insert document row as 'processing'
  const [docRow] = await db
    .insert(documents)
    .values({
      userId,
      filename: file.name,
      fileType: file.type,
      fileSizeBytes: file.size,
      status: "processing",
    })
    .returning();

  try {
    // 5. Process and embed
    const buffer = Buffer.from(await file.arrayBuffer());
    const chunks = await processDocument(buffer, file.name, file.type, userId);
    const count = await embedAndUpsert(chunks, userId);

    // 6. Update document row as 'ready'
    await db
      .update(documents)
      .set({ status: "ready", chunkCount: count })
      .where(eq(documents.id, docRow.id));

    // 7. Increment user doc count
    await incrementDocCount(userId);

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
