import { isCanonicalUuid } from "@/lib/validate/uuid";
import { validateLoungeSkipBody } from "@/lib/validate/music";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { skipLoungeItem } from "@/server/music/lounge";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

/**
 * Skips the playing lounge item (PRE-15, PTS-12). Every tier may call it, as a member with an active check-in in the
 * lounge. Domain refusals (404, 409 `not_a_lounge` / `not_checked_in` / `price_changed`, 422 `not_allowed` /
 * `not_checked_in_here` / `not_enough_points`) come from the service before any write. An item that is no longer the
 * playing head is 200 with `skipped: false` and nothing charged. The response never names the skipper. The only
 * 401/403 come from the wrapper (R7).
 */
export const POST = withAuth<{ id: string; itemId: string }>(
  async (req, ctx, route) => {
    const { id, itemId } = await route.params;
    if (!isCanonicalUuid(id) || !isCanonicalUuid(itemId)) return apiError(404, "not_found");
    const j = await readJson(req);
    if (!j.ok) return apiError(400, "invalid_request");
    const v = validateLoungeSkipBody(j.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await skipLoungeItem(pool, ctx.scope, ctx.sub, ctx.access, ctx.tier, id, itemId, {
      expectedPrice: v.value.expectedPrice,
    });
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
