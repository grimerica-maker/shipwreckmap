import { NextResponse } from "next/server";
import { getStripe, getClerk, sessionIsOurs, subscriptionIsOurs } from "../../../../lib/proTier";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

// The buyer's account: the ID the checkout link carried, else the account that
// owns the email used at checkout.
async function findUserId(clerk, { clientRef, email }) {
  if (clientRef) {
    try { await clerk.users.getUser(clientRef); return clientRef; } catch (e) {}
  }
  if (email) {
    const users = await clerk.users.getUserList({ emailAddress: [email] });
    const list = users?.data || users || [];
    if (list[0]?.id) return list[0].id;
  }
  return null;
}

export async function POST(request) {
  const stripe = getStripe();
  if (!stripe || !webhookSecret) {
    return NextResponse.json({ error: "webhook_not_configured" }, { status: 503 });
  }

  const body = await request.text();
  const sig = request.headers.get("stripe-signature");

  let event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err) {
    console.error("Stripe webhook signature verification failed:", err.message);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      // This Stripe account sells many things; only ShipwreckMap products count here.
      if (await sessionIsOurs(stripe, session)) {
        const clerk = await getClerk();
        // The checkout link sends the account ID as client_reference_id. (This used to
        // read session.metadata.clerk_user_id, which the link never fills, so a
        // purchase could not switch Pro on.)
        const userId = await findUserId(clerk, {
          clientRef: session.client_reference_id || session.metadata?.clerk_user_id,
          email: session.customer_details?.email || session.customer_email,
        });
        if (userId) {
          const tier = session.mode === "payment" ? "lifetime" : "pro";
          const user = await clerk.users.getUser(userId);
          if (!(tier === "pro" && user.publicMetadata?.shipmap_tier === "lifetime")) {
            await clerk.users.updateUserMetadata(userId, { publicMetadata: { shipmap_tier: tier } });
          }
          console.log(`ShipwreckMap: Set ${userId} to ${tier}`);
        } else {
          // No account yet: /api/sync-pro picks the purchase up when they sign in.
          console.log(`ShipwreckMap: paid session ${session.id} has no account yet`);
        }
      }
    }

    if (event.type === "customer.subscription.deleted") {
      // A yearly plan ended: back to free. Lifetime buyers keep Pro.
      const sub = event.data.object;
      if (await subscriptionIsOurs(stripe, sub)) {
        const customer = await stripe.customers.retrieve(sub.customer);
        const email = customer && !customer.deleted ? customer.email : null;
        if (email) {
          const clerk = await getClerk();
          const users = await clerk.users.getUserList({ emailAddress: [email] });
          for (const u of users?.data || users || []) {
            if (u.publicMetadata?.shipmap_tier === "pro") {
              await clerk.users.updateUserMetadata(u.id, { publicMetadata: { shipmap_tier: "free" } });
              console.log(`ShipwreckMap: yearly plan ended, set ${u.id} to free`);
            }
          }
        }
      }
    }
  } catch (err) {
    // 500 makes Stripe send the event again later.
    console.error("ShipwreckMap webhook failed:", err?.message || err);
    return NextResponse.json({ error: "handler_failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
