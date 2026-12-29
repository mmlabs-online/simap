import { validateOpenRound } from "@/lib/validate/xidach";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";
import { asXidachWrite } from "@/server/xidach/in-flight";
import { xidachResponse } from "@/server/xidach/respond";
import { openRound } from "@/server/xidach/rounds";
import { settleXidachQuietly } from "@/server/xidach/settle";

export const dynamic = "force-dynamic";

/** GAM-15: opens a round. */
export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateOpenRound(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return asXidachWrite(ctx, async () => {
      await settleXidachQuietly(pool, ctx.scope, { sub: ctx.sub, roomId: v.value.roomId });
      return xidachResponse(await openRound(pool, ctx.scope, ctx, v.value));
    });
  },
  { tier: "user" },
);
