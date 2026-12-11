import { toPublicSettings } from "@/lib/points/history";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readPointsSettings } from "@/server/points/settings";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** PTS-02: any member reads whether points are on and the public values; always 200 (never points_off). */
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const s = await readPointsSettings(pool, ctx.scope);
    return Response.json(toPublicSettings(s), { headers: NO_STORE });
  },
  { tier: "user" },
);
