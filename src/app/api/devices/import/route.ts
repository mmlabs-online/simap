import { DEVICE_IMPORT_LIMITS } from "@/lib/devices/import";
import { canCreate } from "@/lib/devices/rules";
import { getPool } from "@/server/db/pool";
import { confirmImport } from "@/server/devices/import";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readBytes } from "@/server/request/read-bytes";

export const dynamic = "force-dynamic";

/** Admin only (DEV-13). The gate runs before the pool, the body and every query (R7). Writes the devices, audit rows and notifications in one transaction. */
export const POST = withAuth(
  async (req, ctx) => {
    if (!canCreate(ctx.tier)) return apiError(422, "not_allowed");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readBytes(req, DEVICE_IMPORT_LIMITS.maxBytes, ["text/csv", "text/plain"]);
    if (!body.ok) {
      if (body.reason === "read") return apiError(400, "invalid_request");
      return apiError(422, body.reason === "too_large" ? "import_too_large" : "import_not_csv");
    }
    const r = await confirmImport(pool, ctx.scope, ctx.sub, body.bytes, new Date());
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { status: 201, headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
