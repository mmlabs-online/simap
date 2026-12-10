import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { listOwnUnlockedItemIds } from "@/server/points/unlock";

export const dynamic = "force-dynamic";

/** PTS-09: the caller's unlocked wardrobe item ids ("Owned"), also for items hidden or repriced since. */
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await listOwnUnlockedItemIds(pool, ctx.scope, { sub: ctx.sub, access: ctx.access });
    return Response.json(r, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
