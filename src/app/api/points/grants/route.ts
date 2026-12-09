import type { ApiErrorBody } from "@/lib/api/error";
import { validateGrantBody } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { grantPoints } from "@/server/points/grants";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateGrantBody(json.body);
    if (!v.ok) {
      if (v.field === "body") return apiError(400, "invalid_request");
      return v.field === "points"
        ? apiError(422, "invalid_points")
        : apiError(422, "invalid_reason");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await grantPoints(
      pool,
      ctx.scope,
      { sub: ctx.sub, tier: ctx.tier === "admin" ? "admin" : "manager" },
      v.value,
    );
    if (r.ok) return Response.json({ entry: r.entry }, { status: r.status, headers: NO_STORE });
    if (r.code === "grant_limit") {
      const body: ApiErrorBody = {
        error: { code: "grant_limit", limit: r.limit, cap: r.cap, remaining: r.remaining },
      };
      return Response.json(body, { status: 422, headers: NO_STORE });
    }
    return apiError(r.status, r.code);
  },
  { tier: "manager" },
);
