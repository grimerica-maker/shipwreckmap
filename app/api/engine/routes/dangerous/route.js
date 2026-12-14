import { cachedEngineGet } from "../../../../../lib/engineData";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// /api/engine/routes/dangerous — the cacheable version of this path (see lib/engineData.js).
export function GET() {
  return cachedEngineGet("routes/dangerous", 86400);
}
