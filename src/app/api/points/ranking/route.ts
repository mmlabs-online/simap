import { validateRankingQuery } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readRanking } from "@/server/points/ranking";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** PTS-08: one cookie board (richest, earners, spenders; D226) of the token's org. Read only; the caller is the verified sub, never a request value. */
export const GET = withAuth(
  async (req, ctx) => {
    const q = validateRankingQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await readRanking(pool, ctx.scope, ctx.sub, ctx.access, q.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "user" },
);
