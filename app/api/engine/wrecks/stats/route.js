import { cachedEngineGet } from "../../../../../lib/engineData";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// /api/engine/wrecks/stats — the cacheable version of this path (see lib/engineData.js).
export function GET() {
  return cachedEngineGet("wrecks/stats", 3600);
}
