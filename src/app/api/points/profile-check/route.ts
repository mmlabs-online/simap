import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { checkOwnProfileComplete } from "@/server/points/auto";

export const dynamic = "force-dynamic";

/** PTS-04 "on opening My Portal": pays profile complete once if the profile qualifies. Idempotent; always 204. */
export const POST = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    await checkOwnProfileComplete(pool, ctx.scope, ctx.sub);
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
