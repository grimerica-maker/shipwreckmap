// Server-only: work out a signed-in user's ShipwreckMap Pro tier from Stripe and
// save it on their Clerk account. Used by /api/sync-pro.
//
// One Stripe account serves every SimulationMaps site plus other businesses, so only
// purchases whose product name matches PRODUCT_MATCH count ("ShipwreckMap",
// "ShipwreckMap Annual").

import Stripe from "stripe";
import { clerkClient } from "@clerk/nextjs/server";

export const PRODUCT_MATCH = new RegExp(process.env.STRIPE_PRODUCT_MATCH || "shipwreck", "i");

let _stripe = null;
export function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  if (!_stripe) _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  return _stripe;
}

export async function getClerk() {
  return typeof clerkClient === "function" ? await clerkClient() : clerkClient;
}

const productNames = new Map();
export async function productIsOurs(stripe, productId) {
  if (!productId) return false;
  if (!productNames.has(productId)) {
    const product = await stripe.products.retrieve(productId);
    productNames.set(productId, product.name || "");
  }
  return PRODUCT_MATCH.test(productNames.get(productId));
}

export async function subscriptionIsOurs(stripe, sub) {
  for (const item of sub.items?.data || []) {
    const pid = typeof item.price?.product === "string" ? item.price.product : item.price?.product?.id;
    if (await productIsOurs(stripe, pid)) return true;
  }
  return false;
}

export async function sessionIsOurs(stripe, session) {
  const items = await stripe.checkout.sessions.listLineItems(session.id, { limit: 20 });
  return items.data.some((li) => PRODUCT_MATCH.test(li.description || ""));
}

// "lifetime" | "pro" (active yearly plan) | "free"
export async function resolveTierForEmails(emails) {
  const stripe = getStripe();
  let best = "free";
  if (!stripe || !emails?.length) return best;

  for (const rawEmail of emails) {
    const email = String(rawEmail || "").trim().toLowerCase();
    if (!email) continue;

    // One-time purchases (lifetime). Covers checkouts that made no Stripe customer.
    const sessions = await stripe.checkout.sessions.list({
      customer_details: { email },
      status: "complete",
      limit: 100,
      expand: ["data.line_items"],
    });
    for (const s of sessions.data) {
      if (s.payment_status !== "paid" || s.mode !== "payment") continue;
      const names = (s.line_items?.data || []).map((li) => li.description || "");
      if (names.some((n) => PRODUCT_MATCH.test(n))) return "lifetime";
    }

    // Yearly plans, via the customer records with that email.
    const customers = await stripe.customers.list({ email, limit: 10 });
    for (const c of customers.data) {
      const subs = await stripe.subscriptions.list({ customer: c.id, status: "all", limit: 20 });
      for (const sub of subs.data) {
        if (!["active", "trialing", "past_due"].includes(sub.status)) continue;
        if (await subscriptionIsOurs(stripe, sub)) best = "pro";
      }
    }
  }
  return best;
}

export function verifiedEmails(user) {
  return (user?.emailAddresses || [])
    .filter((e) => e.verification?.status === "verified")
    .map((e) => e.emailAddress);
}

const RANK = { free: 0, pro: 1, lifetime: 2 };

// Looks up the user's purchases and raises their tier if Stripe shows more than
// Clerk has. It never lowers a tier: cancellations are handled by the webhook, and
// a tier granted by hand in Clerk must not be taken away by a lookup.
export async function syncUserTier(userId) {
  const clerk = await getClerk();
  const user = await clerk.users.getUser(userId);
  const current = user.publicMetadata?.shipmap_tier || "free";
  const found = await resolveTierForEmails(verifiedEmails(user));
  if ((RANK[found] || 0) <= (RANK[current] || 0)) return { tier: current, changed: false };
  await clerk.users.updateUserMetadata(userId, { publicMetadata: { shipmap_tier: found } });
  console.log(`ShipwreckMap: sync set ${userId} to ${found}`);
  return { tier: found, changed: true };
}
