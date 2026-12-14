import { ImageResponse } from 'next/og';
import { FAMOUS_WRECKS } from '../../../lib/famousWrecks';

export const runtime = 'edge';

// Preview picture for a famous-wreck page (1200 x 630), drawn on request.
export async function GET(request) {
  const slug = new URL(request.url).searchParams.get('w');
  const w = FAMOUS_WRECKS.find((x) => x.slug === slug);
  const title = w ? `The wreck of ${w.short}` : '87,000 shipwrecks on one map';
  const badge = w ? `Lost ${w.year}` : 'ShipwreckMap';
  const where = w ? `${Math.abs(w.lat).toFixed(1)}°${w.lat >= 0 ? 'N' : 'S'}  ${Math.abs(w.lng).toFixed(1)}°${w.lng >= 0 ? 'E' : 'W'} · ${w.place}` : 'Ships, submarines and aircraft';
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 64, color: '#e0f2fe', background: 'linear-gradient(160deg, #020617 0%, #0c3d5f 60%, #1a6b9a 100%)', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', fontSize: 34, fontWeight: 700, letterSpacing: 2 }}>SHIPWRECKMAP</div>
          <div style={{ display: 'flex', fontSize: 26, padding: '10px 22px', borderRadius: 999, background: 'rgba(255,255,255,0.12)', border: '2px solid rgba(255,255,255,0.3)' }}>{badge}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: title.length > 34 ? 64 : 78, fontWeight: 800, lineHeight: 1.08 }}>{title}</div>
          <div style={{ display: 'flex', marginTop: 22, fontSize: 30, color: '#7dd3fc' }}>{where}</div>
          <div style={{ display: 'flex', marginTop: 10, fontSize: 26, color: '#bae6fd' }}>See where it lies on shipwreckmap.ca</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=604800' } }
  );
}
