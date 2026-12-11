import { validatePointsListQuery } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { listOwnClaims } from "@/server/points/missions";
import { NO_STORE, refusalResponse } from "../respond";

export const dynamic = "force-dynamic";

/** PTS-06: the caller's own claims, newest first. */
export const GET = withAuth(
  async (req, ctx) => {
    const q = validatePointsListQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await listOwnClaims(pool, ctx.scope, ctx, q.value);
    if (!r.ok) return refusalResponse(r);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "user" },
);
