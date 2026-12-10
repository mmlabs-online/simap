import { validateTrackPatch } from "@/lib/validate/music";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { getDrive } from "@/server/drive/drive";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { deleteTrack, renameTrack } from "@/server/music/library";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

// tier "user" + Admin check: a non-Admin gets a domain 422, never the wrapper's 403 (R7).
export const PATCH = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    if (ctx.tier !== "admin") return apiError(422, "not_allowed");
    const body = await readJson(req);
    if (!body.ok) return apiError(400, "invalid_request");
    const v = validateTrackPatch(body.body);
    if (!v.ok) return apiError(v.status, v.code);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await renameTrack(pool, ctx.scope, ctx.sub, id, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);

// tier "user": the owner check needs the row, so a refusal is the service's 422 `not_allowed`, never the wrapper's 403 (R7).
export const DELETE = withAuth<{ id: string }>(
  async (_req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await deleteTrack(
      pool,
      getDrive,
      ctx.scope,
      { sub: ctx.sub, isAdmin: ctx.tier === "admin" },
      id,
    );
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
