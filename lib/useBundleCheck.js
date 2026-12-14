'use client';
import { useEffect, useState } from 'react';
import { useUser } from '@clerk/nextjs';

// Purchases are looked up by this site's own /api/sync-pro. That route needs a
// signed-in session, checks Stripe on the server and saves the answer on the
// user's account: their own ShipwreckMap tier, and `simmaps_bundle` if they own the
// SimulationMaps bundle. Nothing about the buyer travels in a URL, and nobody
// can ask about another person's email address.

const TIER_KEY = 'shipmap_tier';
const PAID_TIERS = ['pro', 'lifetime', 'pro_lifetime'];
const DAY = 24 * 60 * 60 * 1000;
const RETRY = 10 * 60 * 1000;

// True for every value a paid tier has been stored as.
export function isPaidTier(tier) {
  return PAID_TIERS.includes(tier);
}

let inFlight = null;

// Ask the server to look again. Resolves to { tier, bundle, changed } or null.
export async function syncPurchases(user) {
  if (!user) return null;
  if (!inFlight) {
    inFlight = fetch('/api/sync-pro', { method: 'POST' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    inFlight.finally(() => { inFlight = null; });
  }
  const result = await inFlight;
  if (result?.changed) {
    try { await user.reload(); } catch (e) {}
  }
  return result;
}

// Returns { active, plan, loading } for the SimulationMaps bundle, and keeps the
// account's purchases fresh: a signed-in visitor without Pro is re-checked at
// most every 10 minutes, one with Pro once a day.
export function useBundleCheck() {
  const { user, isLoaded } = useUser();
  const [loading, setLoading] = useState(false);
  const userId = user?.id;
  const plan = user?.publicMetadata?.simmaps_bundle || null;
  const paid = !!plan || isPaidTier(user?.publicMetadata?.[TIER_KEY]);

  useEffect(() => {
    if (!isLoaded || !userId) return undefined;
    const key = `sm_sync_${userId}`;
    let last = 0;
    try { last = Number(localStorage.getItem(key)) || 0; } catch (e) {}
    if (Date.now() - last < (paid ? DAY : RETRY)) return undefined;
    try { localStorage.setItem(key, String(Date.now())); } catch (e) {}
    let cancelled = false;
    setLoading(true);
    syncPurchases(user).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, userId]);

  return { active: !!plan, plan, loading };
}
