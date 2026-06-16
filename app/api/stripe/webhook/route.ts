import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { db } from "@/lib/db";
import { userProfiles } from "@/lib/db/schema";
import { stripe } from "@/lib/saas/stripe";

// IMPORTANT: must use the raw request body for Stripe signature verification.
export async function POST(req: NextRequest) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");

  if (!sig) {
    return NextResponse.json(
      { error: "Missing stripe-signature header" },
      { status: 400 }
    );
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET ?? ""
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "invalid";
    return NextResponse.json(
      { error: `Webhook signature failed: ${message}` },
      { status: 400 }
    );
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const checkout = event.data.object as Stripe.Checkout.Session;
      const userId = checkout.metadata?.userId;
      if (!userId) {
        break;
      }

      await db
        .update(userProfiles)
        .set({
          plan: "pro",
          stripeCustomerId: checkout.customer as string,
          stripeSubscriptionId: checkout.subscription as string,
          updatedAt: new Date(),
        })
        .where(eq(userProfiles.id, userId));
      break;
    }

    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      await db
        .update(userProfiles)
        .set({
          plan: "free",
          stripeSubscriptionId: null,
          updatedAt: new Date(),
        })
        .where(eq(userProfiles.stripeCustomerId, sub.customer as string));
      break;
    }

    case "invoice.payment_failed": {
      // Stripe retries automatically; just log for now. Hook up email here later.
      const invoice = event.data.object as Stripe.Invoice;
      // biome-ignore lint/suspicious/noConsole: payment failure is worth logging
      console.warn("Payment failed for customer:", invoice.customer);
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true });
}
