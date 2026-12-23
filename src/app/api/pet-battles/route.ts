import { validateOpenBattle } from "@/lib/validate/pet-battle";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { openChallenge } from "@/server/pet-battle/challenge";
import { asBattleWrite } from "@/server/pet-battle/in-flight";
import { readRoomBattle } from "@/server/pet-battle/read";
import { battleJson, battleResponse } from "@/server/pet-battle/respond";
import { settleBattlesQuietly } from "@/server/pet-battle/settle";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

/** GAM-11: the arena state of one room. */
export const GET = withAuth(
  async (req, ctx) => {
    const roomId = new URL(req.url).searchParams.get("roomId");
    if (!isCanonicalUuid(roomId)) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    await settleBattlesQuietly(pool, ctx.scope);
    const r = await readRoomBattle(pool, ctx.scope, ctx, roomId);
    return r.ok ? battleJson(r.value) : apiError(r.status, r.code);
  },
  { tier: "user" },
);

/** GAM-09: opens a challenge. */
export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateOpenBattle(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return asBattleWrite(ctx, async () => {
      await settleBattlesQuietly(pool, ctx.scope, { sub: ctx.sub, roomId: v.value.roomId });
      return battleResponse(await openChallenge(pool, ctx.scope, ctx, v.value));
    });
  },
  { tier: "user" },
);
