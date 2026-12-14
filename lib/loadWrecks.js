// Browser helper: load every wreck. The list is served in a few slices so that
// each one is small enough for the CDN to keep (see lib/engineData.js); this
// fetches them side by side and joins them back into one FeatureCollection.
export async function loadAllWrecks(base = "/api/engine") {
  const get = (part) =>
    fetch(`${base}/wrecks/all?part=${part}`).then((r) => {
      if (!r.ok) throw new Error(`wrecks part ${part}: ${r.status}`);
      return r.json();
    });
  const first = await get(0);
  const parts = Number(first.parts) || 1;
  const rest = await Promise.all(Array.from({ length: parts - 1 }, (_, i) => get(i + 1)));
  const features = [first, ...rest].flatMap((p) => p.features || []);
  return { type: "FeatureCollection", features };
}
