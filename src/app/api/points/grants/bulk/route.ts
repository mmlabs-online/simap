import type { ApiErrorBody } from "@/lib/api/error";
import { BULK_GRANT_BODY_MAX_BYTES } from "@/lib/points/bulk-grant";
import { validateBulkGrantBody } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { bulkGrantPoints, readBulkGrantPreview } from "@/server/points/bulk-grants";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

// tier "user" + an Admin check: a Manager or User gets a domain 422, never the wrapper's 403 (R7, as devices bulk)
export const POST = withAuth(
  async (req, ctx) => {
    if (ctx.tier !== "admin") return apiError(422, "not_allowed");
    const json = await readJson(req, BULK_GRANT_BODY_MAX_BYTES);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateBulkGrantBody(json.body);
    if (!v.ok) return apiError(v.status, v.code);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await bulkGrantPoints(pool, ctx.scope, { sub: ctx.sub }, v.value);
    if (r.ok) return Response.json(r.value, { headers: NO_STORE });
    if (r.code === "grant_limit") {
      const body: ApiErrorBody = {
        error: { code: "grant_limit", limit: r.limit, cap: r.cap, remaining: r.remaining },
      };
      return Response.json(body, { status: 422, headers: NO_STORE });
    }
    return apiError(r.status, r.code);
  },
  { tier: "user" },
);

/** What `all: true` would grant now and the caller's own member id (for the Select-all count). */
export const GET = withAuth(
  async (_req, ctx) => {
    if (ctx.tier !== "admin") return apiError(422, "not_allowed");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await readBulkGrantPreview(pool, ctx.scope, ctx.sub);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "user" },
);
