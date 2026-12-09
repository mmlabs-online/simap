import { validatePointsListQuery } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { listManagedMissions } from "@/server/points/missions";
import { NO_STORE, refusalResponse } from "../respond";

export const dynamic = "force-dynamic";

/** PTS-06: missions the caller may decide, open and closed (an Admin sees all, a Manager their own). */
export const GET = withAuth(
  async (req, ctx) => {
    const q = validatePointsListQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await listManagedMissions(pool, ctx.scope, ctx, q.value);
    if (!r.ok) return refusalResponse(r);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "manager" },
);
