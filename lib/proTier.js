// Server-only: looks up what a signed-in user has bought and saves it on their
// Clerk account. Used by /api/sync-pro.
//
// One Stripe account serves every SimulationMaps site plus other businesses
// (podcast pledges, rentals, donations), so only two kinds of purchase count
// here: ShipwreckMap's own products (product name matches PRODUCT_MATCH) and the
// SimulationMaps bundle.

import Stripe from 'stripe';
import { clerkClient } from '@clerk/nextjs/server';

export const TIER_KEY = 'shipmap_tier';
export const TIER_YEARLY = 'pro';
export const TIER_LIFETIME = 'lifetime';
export const BUNDLE_KEY = 'simmaps_bundle'; // 'annual' | 'lifetime' | not set

export const PRODUCT_MATCH = new RegExp(process.env.STRIPE_PRODUCT_MATCH || 'shipwreck', 'i');

// SimulationMaps Bundle prices (the same ids the hub's webhook uses), with the
// product name as a fallback in case a price is ever replaced.
const BUNDLE_PRICES = {
  price_1TNcXBHlAXaRcljVarZn3xnz: 'lifetime',
  price_1TNcWnHlAXaRcljVc3T2OA00: 'annual',
};
const BUNDLE_NAME = /simulation\s*maps\s+bundle/i;

// Every value a paid tier has ever been stored as on this site.
const RANK = { free: 0, pro: 1, lifetime: 2, pro_lifetime: 2 };

let _stripe = null;
export function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  if (!_stripe) _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  return _stripe;
}

export async function getClerk() {
  return typeof clerkClient === 'function' ? await clerkClient() : clerkClient;
}

const productNames = new Map();
async function productName(stripe, productId) {
  if (!productId) return '';
  if (!productNames.has(productId)) {
    const product = await stripe.products.retrieve(productId);
    productNames.set(productId, product.name || '');
  }
  return productNames.get(productId);
}

function productIdOf(item) {
  const p = item?.price?.product;
  return typeof p === 'string' ? p : p?.id;
}

function bundlePlanOfLineItem(li) {
  const byPrice = BUNDLE_PRICES[li.price?.id];
  if (byPrice) return byPrice;
  const name = li.description || '';
  if (!BUNDLE_NAME.test(name)) return null;
  return /life/i.test(name) ? 'lifetime' : 'annual';
}

// A one-time payment that was later refunded in full no longer counts.
async function wasRefunded(stripe, session) {
  const id = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  if (!id) return false;
  try {
    const intent = await stripe.paymentIntents.retrieve(id, { expand: ['latest_charge'] });
    return intent.latest_charge?.refunded === true;
  } catch (e) {
    return false; // can't tell: give the buyer the benefit of the doubt
  }
}

// Returns { tier: 'free' | TIER_YEARLY | TIER_LIFETIME, bundle: null | 'annual' | 'lifetime' }
export async function lookupPurchases(emails) {
  const stripe = getStripe();
  const found = { tier: 'free', bundle: null };
  if (!stripe || !emails?.length) return found;

  for (const rawEmail of emails) {
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!email) continue;

    // One-time purchases (lifetime). Also covers checkouts that made no Stripe customer.
    const sessions = await stripe.checkout.sessions.list({
      customer_details: { email },
      status: 'complete',
      limit: 100,
      expand: ['data.line_items'],
    });
    for (const s of sessions.data) {
      if (s.payment_status !== 'paid' || s.mode !== 'payment') continue;
      const items = s.line_items?.data || [];
      const ours = found.tier !== TIER_LIFETIME && items.some((li) => PRODUCT_MATCH.test(li.description || ''));
      const bundle = found.bundle !== 'lifetime' && items.some((li) => bundlePlanOfLineItem(li) === 'lifetime');
      if (!ours && !bundle) continue;
      if (await wasRefunded(stripe, s)) continue;
      if (ours) found.tier = TIER_LIFETIME;
      if (bundle) found.bundle = 'lifetime';
    }

    // Yearly plans, via the customer records with that email.
    const customers = await stripe.customers.list({ email, limit: 10 });
    for (const c of customers.data) {
      const subs = await stripe.subscriptions.list({ customer: c.id, status: 'all', limit: 30 });
      for (const sub of subs.data) {
        if (!['active', 'trialing', 'past_due'].includes(sub.status)) continue;
        for (const item of sub.items?.data || []) {
          const name = await productName(stripe, productIdOf(item));
          if (BUNDLE_PRICES[item.price?.id] || BUNDLE_NAME.test(name)) {
            if (sub.status !== 'past_due' && !found.bundle) found.bundle = 'annual';
          } else if (PRODUCT_MATCH.test(name)) {
            if (found.tier === 'free') found.tier = TIER_YEARLY;
          }
        }
      }
    }
  }
  return found;
}

// Used by the Stripe webhook: does this sale / subscription belong to ShipwreckMap?
export async function productIsOurs(stripe, productId) {
  return PRODUCT_MATCH.test(await productName(stripe, productId));
}

export async function subscriptionIsOurs(stripe, sub) {
  for (const item of sub.items?.data || []) {
    if (await productIsOurs(stripe, productIdOf(item))) return true;
  }
  return false;
}

export async function sessionIsOurs(stripe, session) {
  const items = await stripe.checkout.sessions.listLineItems(session.id, { limit: 20 });
  return items.data.some((li) => PRODUCT_MATCH.test(li.description || ''));
}

export function verifiedEmails(user) {
  return (user?.emailAddresses || [])
    .filter((e) => e.verification?.status === 'verified')
    .map((e) => e.emailAddress);
}

// True when the account may use Pro features: its own tier or the bundle.
export function hasPro(publicMetadata) {
  const tier = publicMetadata?.[TIER_KEY];
  return (RANK[tier] || 0) > 0 || !!publicMetadata?.[BUNDLE_KEY];
}

// Looks up the user's purchases and saves what it finds.
//  - This site's own tier is only ever raised. Cancellations are handled by the
//    Stripe webhook, and a tier granted by hand in Clerk must survive a lookup.
//  - The bundle is set or cleared to match Stripe, which is the record of it.
// If Stripe cannot be reached this throws and nothing is changed.
export async function syncUserTier(userId) {
  const clerk = await getClerk();
  const user = await clerk.users.getUser(userId);
  const meta = user.publicMetadata || {};
  const current = meta[TIER_KEY] || 'free';
  const found = await lookupPurchases(verifiedEmails(user));

  const patch = {};
  if ((RANK[found.tier] || 0) > (RANK[current] || 0)) patch[TIER_KEY] = found.tier;
  if ((meta[BUNDLE_KEY] || null) !== found.bundle) patch[BUNDLE_KEY] = found.bundle;

  const changed = Object.keys(patch).length > 0;
  if (changed) {
    await clerk.users.updateUserMetadata(userId, { publicMetadata: patch });
    console.log(`[sync-pro] ${userId}: ${JSON.stringify(patch)}`);
  }
  return { tier: patch[TIER_KEY] || current, bundle: found.bundle, changed };
}
