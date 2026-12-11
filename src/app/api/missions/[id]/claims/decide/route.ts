import { isCanonicalUuid } from "@/lib/validate/uuid";
import { validateDecideBody } from "@/lib/validate/missions";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { decideClaims } from "@/server/points/missions";
import { readJson } from "@/server/request/read-json";
import { NO_STORE, refusalResponse } from "../../../respond";

export const dynamic = "force-dynamic";

export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateDecideBody(json.body);
    if (!v.ok) {
      if (v.kind === "body") return apiError(400, "invalid_request");
      return v.kind === "count"
        ? apiError(422, "invalid_request")
        : apiError(422, "invalid_reason");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await decideClaims(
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
