import { NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { getUserProfile } from "@/lib/saas/quota";
import { createPortalSession } from "@/lib/saas/stripe";

export async function POST() {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const profile = await getUserProfile(session.user.id, session.user.email);
  if (!profile.stripeCustomerId) {
    return NextResponse.json(
      { error: "No billing account found" },
      { status: 400 }
    );
  }

  const portal = await createPortalSession(profile.stripeCustomerId);
  return NextResponse.json({ url: portal.url });
}
