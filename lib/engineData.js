// Server-only helpers for the big, rarely-changing engine data files.
//
// The catch-all proxy (app/api/engine/[...path]) sends every request to the
// engine uncached. The fixed routes that use these helpers take priority over it
// for the heavy static data, trim what the pages never use, and let Vercel's CDN
// and the browser keep the result. Before this, every visit pulled all 87,000
// wrecks (26 MB of JSON) through a function from the engine.

import { NextResponse } from "next/server";
import { WRECK_CORRECTIONS } from "./wreckCorrections";

const BACKEND_URL = process.env.FLOOD_ENGINE_URL || "http://137.184.86.1:8004";

function cacheHeaders(seconds) {
  return { "Cache-Control": `public, max-age=300, s-maxage=${seconds}, stale-while-revalidate=86400` };
}

// Same curated position fixes the catch-all proxy applies.
function correctFeature(item) {
  const props = item.properties || item;
  const fix = WRECK_CORRECTIONS[props.id];
  if (!fix) return item;
  if (fix.delete) return null;
  if (item.geometry && Array.isArray(item.geometry.coordinates)) {
    item.geometry.coordinates = [fix.lon, fix.lat];
  }
  if ("lat" in props) props.lat = fix.lat;
  if ("lon" in props) props.lon = fix.lon;
  if ("lng" in props) props.lng = fix.lon;
  if ("latitude" in props) props.latitude = fix.lat;
  if ("longitude" in props) props.longitude = fix.lon;
  if (fix.depth_m != null && "depth_m" in props) props.depth_m = fix.depth_m;
  return item;
}

// Fields no page reads. Empty values are dropped too: a missing field and a null
// one behave the same in the pages and in the map's style expressions.
const UNUSED_FIELDS = new Set(["_original_id"]);

function slimFeature(f) {
  const props = {};
  for (const [k, v] of Object.entries(f.properties || {})) {
    if (v === null || v === undefined || v === "" || UNUSED_FIELDS.has(k)) continue;
    props[k] = v;
  }
  const c = f.geometry?.coordinates;
  const geometry = Array.isArray(c) && typeof c[0] === "number"
    ? { type: "Point", coordinates: [Math.round(c[0] * 1e5) / 1e5, Math.round(c[1] * 1e5) / 1e5] }
    : f.geometry;
  return { type: "Feature", geometry, properties: props };
}

// The whole list is about 23 MB of JSON, more than Vercel's CDN will keep as one
// response. So it is served in WRECK_PARTS slices (?part=0 .. WRECK_PARTS-1),
// each small enough to be cached; the pages fetch them side by side and join
// them (lib/loadWrecks.js). Without ?part the full list comes back, uncached.
export const WRECK_PARTS = 6;

// GET wrecks/all: corrected, trimmed, cacheable.
export async function allWrecks(request, seconds = 3600) {
  const partParam = new URL(request.url).searchParams.get("part");
  const part = partParam === null ? null : Number(partParam);
  if (part !== null && !(Number.isInteger(part) && part >= 0 && part < WRECK_PARTS)) {
    return NextResponse.json({ error: "part must be 0 to " + (WRECK_PARTS - 1) }, { status: 400 });
  }
  try {
    const res = await fetch(`${BACKEND_URL}/wrecks/all`, { cache: "no-store" });
    if (!res.ok) return NextResponse.json({ error: "Backend unavailable" }, { status: 502 });
    const data = await res.json();
    const features = [];
    for (const raw of data.features || []) {
      const fixed = correctFeature(raw);
      if (fixed) features.push(slimFeature(fixed));
    }
    if (part === null) {
      return NextResponse.json({ type: "FeatureCollection", features }, { headers: cacheHeaders(seconds) });
    }
    const size = Math.ceil(features.length / WRECK_PARTS);
    return NextResponse.json(
      { type: "FeatureCollection", part, parts: WRECK_PARTS, total: features.length, features: features.slice(part * size, (part + 1) * size) },
      { headers: cacheHeaders(seconds) }
    );
  } catch (err) {
    console.error("wrecks/all failed:", err);
    return NextResponse.json({ error: "Backend unavailable" }, { status: 502 });
  }
}

// GET any other static engine path, passed through unchanged but cacheable.
export async function cachedEngineGet(path, seconds) {
  try {
    const res = await fetch(`${BACKEND_URL}/${path}`, { cache: "no-store" });
    const headers = { "Content-Type": res.headers.get("content-type") || "application/json" };
    if (res.ok) Object.assign(headers, cacheHeaders(seconds));
    return new NextResponse(res.body, { status: res.status, headers });
  } catch (err) {
    console.error(`${path} failed:`, err);
    return NextResponse.json({ error: "Backend unavailable" }, { status: 502 });
  }
}
