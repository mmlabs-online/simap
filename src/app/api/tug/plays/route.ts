import { validateStartPlay } from "@/lib/validate/tug";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";
import { asTugWrite } from "@/server/tug/in-flight";
import { startPlay } from "@/server/tug/plays";

export const dynamic = "force-dynamic";

/** GAM-20: starts a play. */
export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req, 8_192);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateStartPlay(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return asTugWrite(ctx, async () => {
      const r = await startPlay(pool, ctx.scope, ctx, v.value);
      return r.ok
        ? Response.json(r.value, { status: r.status, headers: { "Cache-Control": "no-store" } })
        : apiError(r.status, r.code);
    });
  },
  { tier: "user" },
);
