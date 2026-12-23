import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readMyBattle } from "@/server/pet-battle/read";
import { battleJson } from "@/server/pet-battle/respond";
import { settleBattlesQuietly } from "@/server/pet-battle/settle";

export const dynamic = "force-dynamic";

/** The caller's own battle state. */
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    await settleBattlesQuietly(pool, ctx.scope, "skip");
    return battleJson(await readMyBattle(pool, ctx.scope, ctx));
  },
  { tier: "user" },
);
