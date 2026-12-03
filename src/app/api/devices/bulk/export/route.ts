import { BULK_BODY_MAX_BYTES } from "@/lib/devices/bulk";
import { canBulk } from "@/lib/devices/rules";
import { exportFilename, toCsv } from "@/lib/export/csv";
import { validateBulkIds } from "@/lib/validate/device-bulk";
import { getPool } from "@/server/db/pool";
import { exportSelectedDevices } from "@/server/export/export";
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
    const { columns, rows } = await exportSelectedDevices(pool, ctx.scope, v.value);
    return new Response(toCsv(columns, rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="${exportFilename("devices", new Date())}"`,
        "X-Content-Type-Options": "nosniff",
        "X-Export-Skipped": String(v.value.length - rows.length),
      },
    });
  },
  { tier: "user" },
);
