import { isCanonicalUuid } from "@/lib/validate/uuid";
import { validateLoungeAddBody } from "@/lib/validate/music";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { addToLounge } from "@/server/music/lounge";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

/**
 * Adds a library track to the lounge queue (PRE-15). Every tier may call it; the domain refusals (404, 409, 422) come
 * from the service, before any memory write; with points on the add is charged (PTS-12): 409 `price_changed` and 422
 * `not_enough_points` come after every other refusal, and a re-sent `requestId` answers 200 without a second charge.
 * The only 401/403 come from the wrapper (R7).
 */
export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const j = await readJson(req);
    if (!j.ok) return apiError(400, "invalid_request");
    const v = validateLoungeAddBody(j.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await addToLounge(
      pool,
      ctx.scope,
      ctx.sub,
      ctx.access,
      ctx.tier,
      id,
      v.value.trackId,
      { requestId: v.value.requestId, expectedPrice: v.value.expectedPrice },
    );
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
