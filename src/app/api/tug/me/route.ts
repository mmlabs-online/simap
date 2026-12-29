import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readMyTug } from "@/server/tug/read";

export const dynamic = "force-dynamic";

/** GAM-21: the caller's own tug-of-war state. */
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const state = await readMyTug(pool, ctx.scope, ctx);
    return Response.json(state, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
