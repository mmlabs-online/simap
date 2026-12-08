import { parsePositionWrite } from "@/lib/validate/position";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { setOwnPosition } from "@/server/positions/positions";
import { getPositions } from "@/server/realtime/positions";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req, 1024);
    if (!json.ok) return apiError(400, "invalid_request");
    const p = parsePositionWrite(json.body);
    if (!p.ok) return apiError(400, "invalid_request");
    // OQ-125: decided before any database work; a refused attempt changes nothing.
    const rate = getPositions().limiter.check(ctx.scope.orgId, ctx.sub);
    if (!rate.ok) {
      const res = apiError(429, "too_many_moves");
      res.headers.set("Retry-After", String(rate.retryAfterS));
      return res;
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await setOwnPosition(
      pool,
      ctx.scope,
      ctx.sub,
      ctx.access,
      ctx.tier,
      id,
      p.value,
      new Date(),
    );
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "user" },
);
