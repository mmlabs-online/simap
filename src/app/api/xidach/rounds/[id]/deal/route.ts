import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { dealRound } from "@/server/xidach/actions";
import { asXidachWrite } from "@/server/xidach/in-flight";
import { xidachResponse } from "@/server/xidach/respond";
import { settleXidachQuietly } from "@/server/xidach/settle";

export const dynamic = "force-dynamic";

/** GAM-15: the banker deals before the betting time is over. */
export const POST = withAuth<{ id: string }>(
  async (_req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return asXidachWrite(ctx, async () => {
      await settleXidachQuietly(pool, ctx.scope, { sub: ctx.sub, roundId: id });
      return xidachResponse(await dealRound(pool, ctx.scope, ctx, id));
    });
  },
  { tier: "user" },
);
