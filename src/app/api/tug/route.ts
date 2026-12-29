import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readRoomTug } from "@/server/tug/read";

export const dynamic = "force-dynamic";

/** GAM-21: the tug-of-war machines of one room. */
export const GET = withAuth(
  async (req, ctx) => {
    const roomId = new URL(req.url).searchParams.get("roomId");
    if (!isCanonicalUuid(roomId)) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await readRoomTug(pool, ctx.scope, ctx, roomId);
    return r.ok
      ? Response.json(r.value, { headers: { "Cache-Control": "no-store" } })
      : apiError(r.status, r.code);
  },
  { tier: "user" },
);
