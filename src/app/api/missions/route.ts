import { workDateUtc7 } from "@/lib/presence/work-date";
import { validateMissionCreate } from "@/lib/validate/missions";
import { validatePointsListQuery } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { createMission, listMissions } from "@/server/points/missions";
import { readJson } from "@/server/request/read-json";
import { invalidResponse, NO_STORE, refusalResponse } from "./respond";

export const dynamic = "force-dynamic";

/** PTS-06: open missions with the caller's claim and the creator's waiting count. */
export const GET = withAuth(
  async (req, ctx) => {
    const q = validatePointsListQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await listMissions(pool, ctx.scope, ctx, q.value);
    if (!r.ok) return refusalResponse(r);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "user" },
);

export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateMissionCreate(json.body, workDateUtc7(new Date()));
    if (!v.ok) return invalidResponse(v);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await createMission(
      pool,
      ctx.scope,
      { sub: ctx.sub, tier: ctx.tier === "admin" ? "admin" : "manager", access: ctx.access },
      v.value,
    );
    if (!r.ok) return refusalResponse(r);
    return Response.json(r.value, { status: r.status, headers: NO_STORE });
  },
  { tier: "manager" },
);
