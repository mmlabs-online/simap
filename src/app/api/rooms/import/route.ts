import { ROOM_IMPORT_LIMITS, canImportRooms } from "@/lib/rooms/import";
import { getPool } from "@/server/db/pool";
import { confirmRoomImport } from "@/server/rooms/import";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readBytes } from "@/server/request/read-bytes";

export const dynamic = "force-dynamic";

/** Admin only (ROO-04). The gate runs before the pool, the body and every query (R7). Writes the rooms, seats and audit rows in one transaction. */
export const POST = withAuth(
  async (req, ctx) => {
    if (!canImportRooms(ctx.tier)) return apiError(422, "not_allowed");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readBytes(req, ROOM_IMPORT_LIMITS.maxBytes, ["text/csv", "text/plain"]);
    if (!body.ok) {
      if (body.reason === "read") return apiError(400, "invalid_request");
      return apiError(422, body.reason === "too_large" ? "import_too_large" : "import_not_csv");
    }
    const r = await confirmRoomImport(pool, ctx.scope, ctx.sub, body.bytes);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { status: 201, headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
