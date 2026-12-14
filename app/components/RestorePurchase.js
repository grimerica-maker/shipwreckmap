'use client';
import { useState } from 'react';
import { useUser } from '@clerk/nextjs';
import { syncPurchases, isPaidTier } from '../../lib/useBundleCheck';

// "Already bought it?" link for the upgrade screens. Looks the signed-in user's
// purchases up again and switches Pro on if Stripe has one.
export default function RestorePurchase({ style }) {
  const { user } = useUser();
  const [state, setState] = useState('idle'); // idle | busy | found | none | error
  if (!user) return null;

  const run = async () => {
    setState('busy');
    const r = await syncPurchases(user);
    if (!r) setState('error');
    else setState(isPaidTier(r.tier) || r.bundle ? 'found' : 'none');
  };

  const email = user.primaryEmailAddress?.emailAddress;
  return (
    <div style={{ textAlign: 'center', fontSize: 12, lineHeight: 1.5, color: '#a8a29e', marginTop: 12, ...style }}>
      {state === 'idle' && (
        <button
          type="button"
          onClick={run}
          style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
        >
          Already bought it? Check my purchase
        </button>
      )}
      {state === 'busy' && 'Checking your purchases…'}
      {state === 'found' && 'Found it. Pro is on.'}
      {state === 'none' && `No purchase found for ${email || 'this account'}. Sign in with the email address you paid with.`}
      {state === 'error' && 'Could not check right now. Please try again in a minute.'}
    </div>
  );
}
