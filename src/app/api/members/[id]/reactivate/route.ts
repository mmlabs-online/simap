import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { guardAdminTarget } from "@/server/members/admin-guard";
import { reactivateMember } from "@/server/members/manage";

export const dynamic = "force-dynamic";

export const POST = withAuth<{ id: string }>(
  async (_req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const g = await guardAdminTarget(pool, ctx.scope, ctx.tier, id);
    if (!g.ok) return apiError(g.status, g.code);
    const r = await reactivateMember(pool, ctx.scope, ctx.sub, id);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "manager" },
);
