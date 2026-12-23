import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { cancelChallenge } from "@/server/pet-battle/challenge";
import { asBattleWrite } from "@/server/pet-battle/in-flight";
import { battleResponse } from "@/server/pet-battle/respond";
import { settleBattlesQuietly } from "@/server/pet-battle/settle";

export const dynamic = "force-dynamic";

/** GAM-09: the challenger withdraws an open challenge. */
export const POST = withAuth<{ id: string }>(
  async (_req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return asBattleWrite(ctx, async () => {
      await settleBattlesQuietly(pool, ctx.scope);
      return battleResponse(await cancelChallenge(pool, ctx.scope, ctx, id));
    });
  },
  { tier: "user" },
);
