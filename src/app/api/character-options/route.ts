import { getPool } from "@/server/db/pool";
import { listCharacterOptions } from "@/server/character-options/character-options";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";

export const dynamic = "force-dynamic";

export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return Response.json(await listCharacterOptions(pool, ctx.scope), {
      headers: { "Cache-Control": "no-store" },
    });
  },
  { tier: "user" },
);
