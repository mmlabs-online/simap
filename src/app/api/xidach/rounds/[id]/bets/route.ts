import { isCanonicalUuid } from "@/lib/validate/uuid";
import { validatePlaceBet } from "@/lib/validate/xidach";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";
import { asXidachWrite } from "@/server/xidach/in-flight";
import { xidachResponse } from "@/server/xidach/respond";
import { placeBet } from "@/server/xidach/rounds";
import { settleXidachQuietly } from "@/server/xidach/settle";

export const dynamic = "force-dynamic";

/** GAM-15: places a bet. */
export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validatePlaceBet(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return asXidachWrite(ctx, async () => {
      await settleXidachQuietly(pool, ctx.scope, { sub: ctx.sub, roundId: id });
      return xidachResponse(await placeBet(pool, ctx.scope, ctx, id, v.value));
    });
  },
  { tier: "user" },
);
