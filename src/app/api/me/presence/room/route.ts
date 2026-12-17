import type { ApiErrorBody } from "@/lib/api/error";
import { validateMoveRoom } from "@/lib/validate/presence";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { moveRoom } from "@/server/presence/presence";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** PRE-16 *Move room*: moves the active check-in to another room without checking out. */
export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateMoveRoom(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await moveRoom(pool, ctx.scope, ctx.sub, v.value.roomId, new Date(), ctx.access);
    if (!r.ok) {
      if (r.code === "already_checked_in") {
        return Response.json({ error: { code: r.code, room: r.room } } satisfies ApiErrorBody, {
          status: 409,
          headers: NO_STORE,
        });
      }
      return apiError(r.status, r.code);
    }
    return Response.json({ presence: r.value }, { headers: NO_STORE });
  },
  { tier: "user" },
);
