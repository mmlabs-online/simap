import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { logSettleFailure, settleDue } from "@/server/lottery/settle";
import { readLotteryState } from "@/server/lottery/state";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** GAM-05: the SiLoteri state. Settles what is due first (GAM-02); a settle failure never fails the read. */
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    let settling = false;
    try {
      settling = (await settleDue(pool, ctx.scope)).settling;
    } catch (err) {
      logSettleFailure(err);
    }
    const state = await readLotteryState(pool, ctx.scope, ctx.sub, ctx.access, { settling });
    return Response.json(state, { headers: NO_STORE });
  },
  { tier: "user" },
);
