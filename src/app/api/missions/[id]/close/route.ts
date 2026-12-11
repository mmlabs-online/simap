import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { closeMission } from "@/server/points/missions";
import { NO_STORE, refusalResponse } from "../../respond";

export const dynamic = "force-dynamic";

export const POST = withAuth<{ id: string }>(
  async (_req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await closeMission(
      pool,
      ctx.scope,
      { sub: ctx.sub, tier: ctx.tier === "admin" ? "admin" : "manager", access: ctx.access },
      id,
    );
    if (!r.ok) return refusalResponse(r);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "manager" },
);
