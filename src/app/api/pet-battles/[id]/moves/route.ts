import { validateBattleMove } from "@/lib/validate/pet-battle";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { chooseMove } from "@/server/pet-battle/play";
import { battleResponse } from "@/server/pet-battle/respond";
import { settleBattlesQuietly } from "@/server/pet-battle/settle";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

/** GAM-10: chooses a move in the open round. */
export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateBattleMove(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    await settleBattlesQuietly(pool, ctx.scope, "wait");
    return battleResponse(await chooseMove(pool, ctx.scope, ctx, id, v.value));
  },
  { tier: "user" },
);
