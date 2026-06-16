import { NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { getUsageStats } from "@/lib/saas/quota";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const stats = await getUsageStats(session.user.id);
  return NextResponse.json(stats);
}
