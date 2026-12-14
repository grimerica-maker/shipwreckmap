'use client';
import { useEffect, useState } from 'react';

// Small "email me updates" box. The address goes to our own server in the
// request body; nothing is sent until the visitor presses the button.
// The box stays hidden until our backend says it can take signups for this site,
// so it can ship ahead of the backend without ever showing a box that fails.
export default function EmailSignup({ accent = '#1a6b9a', compact = false }) {
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState('');
  const [hp, setHp] = useState('');
  const [state, setState] = useState('idle'); // idle | busy | done | bad | err

  useEffect(() => {
    let alive = true;
    fetch('/api/subscribe').then((r) => (r.ok ? r.json() : null)).then((d) => { if (alive && d && d.ready) setReady(true); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  if (!ready) return null;

  const submit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (state === 'busy') return;
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) { setState('bad'); return; }
    setState('busy');
    try {
      const r = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: value, hp }),
      });
      setState(r.ok ? 'done' : r.status === 400 ? 'bad' : 'err');
    } catch {
      setState('err');
    }
  };

  const box = { marginTop: compact ? 10 : 0, fontFamily: 'Arial, sans-serif', textAlign: 'left' };
  if (state === 'done') {
    return <div style={{ ...box, fontSize: 13, color: '#86efac', fontWeight: 700 }}>✓ You're on the list. We'll email you when there's something new to try.</div>;
  }
  return (
    <form onSubmit={submit} onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} style={box}>
      <div style={{ fontSize: compact ? 12 : 14, color: '#e7e5e4', fontWeight: 700, marginBottom: 6 }}>
        📬 Get new maps and updates by email
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="email" inputMode="email" autoComplete="email" required value={email} placeholder="you@example.com" aria-label="Email address"
          onChange={(e) => { setEmail(e.target.value); if (state !== 'idle') setState('idle'); }}
          style={{ flex: 1, minWidth: 0, background: 'rgba(0,0,0,0.45)', color: '#f5f5f4', border: '1px solid ' + (state === 'bad' ? '#ef4444' : 'rgba(255,255,255,0.22)'), borderRadius: 8, padding: compact ? '8px 10px' : '10px 12px', fontSize: 16, outline: 'none' }}
        />
        {/* hidden from people; bots fill it in and get ignored */}
        <input type="text" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} aria-hidden="true"
          style={{ position: 'absolute', left: -9999, width: 1, height: 1, opacity: 0 }} />
        <button type="submit" disabled={state === 'busy'}
          style={{ background: accent, color: '#fff', border: 'none', borderRadius: 8, padding: compact ? '8px 12px' : '10px 16px', fontSize: 13, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}>
          {state === 'busy' ? '…' : 'Sign up'}
        </button>
      </div>
      <div style={{ fontSize: 11, color: state === 'bad' || state === 'err' ? '#fca5a5' : '#a8a29e', marginTop: 5, lineHeight: 1.4 }}>
        {state === 'bad' ? "That doesn't look like an email address."
          : state === 'err' ? "Couldn't sign you up just now. Try again in a minute."
          : 'New simulations and updates from ShipwreckMap and its sister maps. Unsubscribe anytime.'}
      </div>
    </form>
  );
}
