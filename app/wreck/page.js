import Link from 'next/link';
import { FAMOUS_WRECKS } from '../../lib/famousWrecks';

export const metadata = {
  title: 'Famous shipwrecks, and where they lie | ShipwreckMap',
  description: 'Fifteen of the best-known wrecks on Earth, each with the short version of what happened and its place on the map.',
  alternates: { canonical: '/wreck' },
};

export default function Index() {
  return (
    <main style={{ minHeight: '100vh', background: '#060a12', color: '#e7e0d6', fontFamily: 'system-ui, sans-serif', lineHeight: 1.6 }}>
      <div style={{ maxWidth: 860, margin: '0 auto', padding: '28px 20px 56px' }}>
        <Link href="/" style={{ color: '#38bdf8', fontWeight: 800, letterSpacing: '0.08em', textDecoration: 'none' }}>SHIPWRECKMAP</Link>
        <h1 style={{ fontSize: 'clamp(28px, 6vw, 44px)', lineHeight: 1.1, margin: '22px 0 10px' }}>Famous shipwrecks, and where they lie</h1>
        <p style={{ color: '#d6d3d1', margin: '0 0 26px' }}>Fifteen of the best-known wrecks on Earth, each with the short version of what happened and its place on the map.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
          {FAMOUS_WRECKS.map((p) => (
            <Link key={p.slug} href={`/wreck/${p.slug}`} style={{ padding: '16px', borderRadius: 10, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#e7e0d6', textDecoration: 'none' }}>
              <div style={{ fontWeight: 700, fontSize: 17 }}>{p.name}</div>
              <div style={{ fontSize: 12, color: '#38bdf8', margin: '2px 0 8px' }}>{p.place}</div>
              <div style={{ fontSize: 13, color: '#a8a29e' }}>{p.facts[0]}</div>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
