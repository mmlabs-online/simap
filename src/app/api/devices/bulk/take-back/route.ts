import { BULK_BODY_MAX_BYTES } from "@/lib/devices/bulk";
import { canBulk } from "@/lib/devices/rules";
import { validateBulkIds } from "@/lib/validate/device-bulk";
import { getPool } from "@/server/db/pool";
import { bulkTakeBack } from "@/server/devices/bulk";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

// tier "user" + canBulk: a non-Admin gets a domain 422, never the wrapper's 403 (R7)
export const POST = withAuth(
  async (req, ctx) => {
    if (!canBulk(ctx.tier)) return apiError(422, "not_allowed");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readJson(req, BULK_BODY_MAX_BYTES);
    if (!body.ok) return apiError(422, "invalid_request");
    const v = validateBulkIds(body.body);
    if (!v.ok) return apiError(422, v.code);
    const r = await bulkTakeBack(pool, ctx.scope, ctx.sub, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
