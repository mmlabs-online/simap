import { BULK_BODY_MAX_BYTES } from "@/lib/devices/bulk";
import { todayUtc7 } from "@/lib/devices/holding";
import { validateBulkTransfer } from "@/lib/validate/device-bulk";
import { getPool } from "@/server/db/pool";
import { bulkTransfer } from "@/server/devices/bulk";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

// tier "user" for every member: refusals are domain 422s, never the wrapper's 403 (R7)
export const POST = withAuth(
  async (req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readJson(req, BULK_BODY_MAX_BYTES);
    if (!body.ok) return apiError(422, "invalid_request");
    const v = validateBulkTransfer(body.body, todayUtc7(new Date()));
    if (!v.ok) return apiError(422, v.code);
    const r = await bulkTransfer(pool, ctx.scope, ctx.sub, v.value.ids, {
      toMemberId: v.value.toMemberId,
      note: v.value.note,
    });
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
