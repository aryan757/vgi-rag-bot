import { NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { createCheckoutSession } from "@/lib/saas/stripe";
import { getUserProfile } from "@/lib/saas/quota";

export async function POST() {
  const session = await auth();
  if (
    !session?.user?.id ||
    session.user.type === "guest" ||
    !session.user.email
  ) {
    return NextResponse.json(
      { error: "Please sign in to upgrade." },
      { status: 401 }
    );
  }

  // Ensure a profile exists and record the email for later billing flows.
  await getUserProfile(session.user.id, session.user.email);

  const checkout = await createCheckoutSession(
    session.user.id,
    session.user.email
  );
  return NextResponse.json({ url: checkout.url });
}
