import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readRoomXidach } from "@/server/xidach/read";
import { xidachJson } from "@/server/xidach/respond";
import { settleXidachQuietly } from "@/server/xidach/settle";

export const dynamic = "force-dynamic";

/** GAM-16: the xì dách table of one room. */
export const GET = withAuth(
  async (req, ctx) => {
    const roomId = new URL(req.url).searchParams.get("roomId");
    if (!isCanonicalUuid(roomId)) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    await settleXidachQuietly(pool, ctx.scope);
    const r = await readRoomXidach(pool, ctx.scope, ctx, roomId);
    return r.ok ? xidachJson(r.value) : apiError(r.status, r.code);
  },
  { tier: "user" },
);
