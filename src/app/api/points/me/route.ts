import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { settleDueQuietly } from "@/server/lottery/settle";
import { settleOwnBattleQuietly } from "@/server/pet-battle/settle";
import { readOwnBalance } from "@/server/points/history";
import { settleOwnXidachQuietly } from "@/server/xidach/settle";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** PTS-05 / D161: the caller's balance in the token's org; the browser assembles the cross-org total. */
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    // GAM-02: the own balance read also settles due draws; detached, so it never delays or fails the balance.
    settleDueQuietly(pool, ctx.scope);
    // GAM-10: an overdue own match pays before the balance is read; it never fails the read.
    if (ctx.access !== "super_admin") await settleOwnBattleQuietly(pool, ctx.scope, ctx.sub);
    // GAM-15: likewise an overdue own xì dách round is moved on first: it may deal, play out and pay.
    if (ctx.access !== "super_admin") await settleOwnXidachQuietly(pool, ctx.scope, ctx.sub);
    const r = await readOwnBalance(pool, ctx.scope, ctx.sub, ctx.access);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "user" },
);
