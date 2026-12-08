import { atLeast } from "@/lib/auth/tier";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { removeFromLounge } from "@/server/music/lounge";
import { readMusic } from "@/server/music/playback";

export const dynamic = "force-dynamic";

/**
 * Admin removes a queue item, the playing one included (PRE-15). Anyone else gets a domain refusal before any DB or
 * memory access (R7). An item that is already gone is still 200.
 */
export const DELETE = withAuth<{ id: string; itemId: string }>(
  async (_req, ctx, route) => {
    if (!atLeast(ctx.tier, "admin")) return apiError(422, "not_allowed");
    const { id, itemId } = await route.params;
    if (!isCanonicalUuid(id) || !isCanonicalUuid(itemId)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await removeFromLounge(pool, ctx.scope, id, itemId);
    if (!r.ok) return apiError(r.status, r.code);
    let value = r.value;
    if (!value) {
      // Not (or no longer) a lounge, or disabled: answer with the room's current state.
      const cur = await readMusic(pool, ctx.scope, ctx.tier, id);
      if (!cur.ok) return apiError(cur.status, cur.code);
      value = cur.value;
    }
    return Response.json(value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
