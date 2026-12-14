import { allWrecks } from "../../../../../lib/engineData";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// /api/engine/wrecks/all — the cacheable version of this path (see lib/engineData.js).
export function GET(request) {
  return allWrecks(request, 3600);
}
