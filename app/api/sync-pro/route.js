import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { syncUserTier, getStripe } from "../../../lib/proTier";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/sync-pro — signed-in users only. Looks in Stripe for a ShipwreckMap
// purchase under the user's verified email(s) and switches Pro on if it finds one.
// The map calls it after sign-in (at most once a day), so a purchase still counts
// when the webhook missed it or the buyer paid before making an account.
export async function POST() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  }
  if (!getStripe()) {
    return NextResponse.json({ error: "stripe_not_configured" }, { status: 503 });
  }
  try {
    return NextResponse.json(await syncUserTier(userId));
  } catch (err) {
    console.error("[sync-pro] failed:", err?.message || err);
    return NextResponse.json({ error: "sync_failed" }, { status: 502 });
  }
}
