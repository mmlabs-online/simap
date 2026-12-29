import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { asXidachWrite } from "@/server/xidach/in-flight";
import { xidachResponse } from "@/server/xidach/respond";
import { cancelRound } from "@/server/xidach/rounds";
import { settleXidachQuietly } from "@/server/xidach/settle";

export const dynamic = "force-dynamic";

/** GAM-15: the banker withdraws a round without a bet. */
export const POST = withAuth<{ id: string }>(
  async (_req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return asXidachWrite(ctx, async () => {
      await settleXidachQuietly(pool, ctx.scope, { sub: ctx.sub });
      return xidachResponse(await cancelRound(pool, ctx.scope, ctx, id));
    });
  },
  { tier: "user" },
);
