import { validatePointsListQuery } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { listGrantedBy } from "@/server/points/history";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** OQ-144: the grants and mission approvals the caller made. */
export const GET = withAuth(
  async (req, ctx) => {
    const q = validatePointsListQuery(new URL(req.url).searchParams, { memberId: true });
    if (!q.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await listGrantedBy(pool, ctx.scope, ctx.sub, q.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "manager" },
);
