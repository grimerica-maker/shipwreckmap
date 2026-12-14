import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { syncUserTier, getStripe } from '../../../lib/proTier';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/sync-pro — signed-in users only.
// Looks in Stripe for a ShipwreckMap purchase or a SimulationMaps bundle under the
// user's verified email address(es) and saves the result on their account. The
// site calls it after sign-in, so someone who paid before making an account, or
// whose payment notice never arrived, gets Pro without contacting anyone.
export async function POST() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'sign_in_required' }, { status: 401 });
  }
  if (!getStripe()) {
    return NextResponse.json({ error: 'stripe_not_configured' }, { status: 503 });
  }
  try {
    return NextResponse.json(await syncUserTier(userId));
  } catch (err) {
    console.error('[sync-pro] failed:', err?.message || err);
    return NextResponse.json({ error: 'sync_failed' }, { status: 502 });
  }
}
