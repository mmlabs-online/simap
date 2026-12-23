import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { giveUpMatch } from "@/server/pet-battle/play";
import { battleResponse } from "@/server/pet-battle/respond";
import { settleBattlesQuietly } from "@/server/pet-battle/settle";

export const dynamic = "force-dynamic";

/** GAM-10: a fighter gives up. */
export const POST = withAuth<{ id: string }>(
  async (_req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    await settleBattlesQuietly(pool, ctx.scope, "wait");
    return battleResponse(await giveUpMatch(pool, ctx.scope, ctx, id));
  },
  { tier: "user" },
);
