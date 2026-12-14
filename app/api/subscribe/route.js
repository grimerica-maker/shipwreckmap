// Email signup for ShipwreckMap. One list for the whole map suite, kept on the
// DisasterMap backend with this site's tag. The address arrives in the request
// body and is passed on in the body: it never goes into a URL or a log line here.
// The DisasterMap backend. FLOOD_ENGINE_URL on this site points at the wreck backend, so it is not used here.
const ENGINE = (process.env.SIGNUP_ENGINE_URL || 'http://137.184.86.1:8000').replace(/\/+$/, '');
const SOURCE = 'shipwreckmap';

// Always answered live (never baked in at build time); the cache header below lets the CDN hold the answer for ten minutes.
export const dynamic = 'force-dynamic';

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

// Is the backend ready to take signups for this site? The box asks before it shows itself.
export async function GET() {
  let ready = false;
  try {
    const r = await fetch(`${ENGINE}/subscribe/sources`, { signal: AbortSignal.timeout(4000), next: { revalidate: 600 } });
    if (r.ok) {
      const d = await r.json();
      ready = Array.isArray(d.sources) && d.sources.includes(SOURCE);
    }
  } catch {}
  return json({ ready }, 200, { 'cache-control': 'public, max-age=60, s-maxage=600' });
}

export async function POST(request) {
  let body = {};
  try { body = await request.json(); } catch {}
  const email = typeof body.email === 'string' ? body.email.slice(0, 300) : '';
  const hp = typeof body.hp === 'string' ? body.hp.slice(0, 100) : '';
  if (!email) return json({ ok: false, error: 'bad_email' }, 400);
  const headers = { 'content-type': 'application/json' };
  // the visitor's address, so the backend's per-person limit counts people and not this server
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || request.headers.get('x-real-ip') || '';
  if (ip) headers['x-forwarded-for'] = ip;
  try {
    const r = await fetch(`${ENGINE}/subscribe`, {
      method: 'POST', headers, cache: 'no-store', signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ email, source: SOURCE, hp }),
    });
    if (r.ok) return json({ ok: true });
    return json({ ok: false, error: r.status === 400 ? 'bad_email' : r.status === 429 ? 'slow_down' : 'failed' }, r.status === 400 || r.status === 429 ? r.status : 502);
  } catch {
    return json({ ok: false, error: 'failed' }, 502);
  }
}
