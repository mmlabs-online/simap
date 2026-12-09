import { workDateUtc7 } from "@/lib/presence/work-date";
import { validateMissionEdit } from "@/lib/validate/missions";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { editMission, readMissionDetail } from "@/server/points/missions";
import { readJson } from "@/server/request/read-json";
import { invalidResponse, NO_STORE, refusalResponse } from "../respond";

export const dynamic = "force-dynamic";

export const GET = withAuth<{ id: string }>(
  async (_req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await readMissionDetail(pool, ctx.scope, ctx, id);
    if (!r.ok) return refusalResponse(r);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "user" },
);

export const PATCH = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateMissionEdit(json.body, workDateUtc7(new Date()));
    if (!v.ok) return invalidResponse(v);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await editMission(
      pool,
      ctx.scope,
      { sub: ctx.sub, tier: ctx.tier === "admin" ? "admin" : "manager", access: ctx.access },
      id,
      v.value,
    );
    if (!r.ok) return refusalResponse(r);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "manager" },
);
