import Stripe from "stripe";

// No explicit apiVersion: the installed Stripe SDK pins a compatible default,
// and hardcoding an old literal fails the SDK's type check.
export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");

function appUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    "http://localhost:3000"
  );
}

export async function createCheckoutSession(userId: string, email: string) {
  return await stripe.checkout.sessions.create({
    customer_email: email,
    line_items: [
      {
        price: process.env.STRIPE_PRO_PRICE_ID ?? "",
        quantity: 1,
      },
    ],
    mode: "subscription",
    success_url: `${appUrl()}/dashboard?upgraded=true`,
    cancel_url: `${appUrl()}/pricing`,
    metadata: { userId },
  });
}

export async function createPortalSession(stripeCustomerId: string) {
  return await stripe.billingPortal.sessions.create({
    customer: stripeCustomerId,
    return_url: `${appUrl()}/dashboard`,
  });
}
