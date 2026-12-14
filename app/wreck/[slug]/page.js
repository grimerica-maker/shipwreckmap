import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FAMOUS_WRECKS } from '../../../lib/famousWrecks';

// One page per famous wreck, built ahead of time, each linking straight into the
// simulator with that scenario loaded.
export function generateStaticParams() {
  return FAMOUS_WRECKS.map((p) => ({ slug: p.slug }));
}
export const dynamicParams = false;

const find = (slug) => FAMOUS_WRECKS.find((p) => p.slug === slug);
const simLink = (p) => `/map?famous=${p.slug}`;
const headline = (p) => `The wreck of ${p.short}: where it lies and what happened`;

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const p = find(slug);
  if (!p) return {};
  const description = `${p.facts[0]} ${p.why}`.slice(0, 300);
  return {
    title: `${headline(p)} | ShipwreckMap`,
    description,
    alternates: { canonical: `/wreck/${p.slug}` },
    openGraph: { title: headline(p), description, url: `/wreck/${p.slug}`, images: [{ url: `/api/og?w=${p.slug}`, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', title: headline(p), description },
  };
}

export default async function Page({ params }) {
  const { slug } = await params;
  const p = find(slug);
  if (!p) notFound();
  const others = FAMOUS_WRECKS.filter((o) => o.slug !== p.slug);
  const wrap = { maxWidth: 760, margin: '0 auto', padding: '0 20px' };
  return (
    <main style={{ minHeight: '100vh', background: '#060a12', color: '#e7e0d6', fontFamily: 'system-ui, sans-serif', lineHeight: 1.6 }}>
      <header style={{ ...wrap, padding: '18px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Link href="/" style={{ color: '#38bdf8', fontWeight: 800, letterSpacing: '0.08em', textDecoration: 'none' }}>SHIPWRECKMAP</Link>
        <Link href="/map" style={{ color: '#a8a29e', fontSize: 13, textDecoration: 'none' }}>Open the map →</Link>
      </header>
      <article style={{ ...wrap, paddingTop: 28, paddingBottom: 56 }}>
        <div style={{ fontSize: 12, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#38bdf8', marginBottom: 10 }}>{p.place}</div>
        <h1 style={{ fontSize: 'clamp(30px, 6vw, 48px)', lineHeight: 1.1, margin: '0 0 18px' }}>{headline(p)}</h1>
        <p style={{ fontSize: 18, color: '#d6d3d1', margin: '0 0 26px' }}>{p.why}</p>
        <Link href={simLink(p)} style={{ display: 'inline-block', padding: '16px 28px', borderRadius: 8, background: '#38bdf8', color: '#fff', fontWeight: 800, textDecoration: 'none', letterSpacing: '0.04em' }}>
          See it on the map →
        </Link>
        <p style={{ fontSize: 12, color: '#78716c', marginTop: 10 }}>Free. Opens the map on this wreck, among 87,000 others.</p>

        <h2 style={{ fontSize: 22, margin: '40px 0 12px' }}>What we know about {p.name}</h2>
        <ul style={{ paddingLeft: 20, margin: 0, color: '#d6d3d1' }}>
          {p.facts.map((f) => <li key={f} style={{ marginBottom: 8 }}>{f}</li>)}
        </ul>

        <h2 style={{ fontSize: 22, margin: '40px 0 12px' }}>More famous wrecks</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10 }}>
          {others.map((o) => (
            <Link key={o.slug} href={`/wreck/${o.slug}`} style={{ padding: '12px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#e7e0d6', textDecoration: 'none', fontSize: 14 }}>
              {o.name}
              <span style={{ display: 'block', fontSize: 11, color: '#78716c' }}>{o.place}</span>
            </Link>
          ))}
        </div>
      </article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: headline(p),
          about: p.name,
          description: p.why,
          mainEntityOfPage: `https://www.shipwreckmap.ca/wreck/${p.slug}`,
          publisher: { '@type': 'Organization', name: 'ShipwreckMap' },
        }) }}
      />
    </main>
  );
}
