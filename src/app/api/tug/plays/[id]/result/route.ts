import { validatePlayResult } from "@/lib/validate/tug";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJsonBody } from "@/server/request/read-json";
import { asTugWrite } from "@/server/tug/in-flight";
import { sendResult } from "@/server/tug/plays";

export const dynamic = "force-dynamic";

/** GAM-20: takes the input of a match; the server replays it and decides. */
export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    // 1000 entries are about 4 KB, so a longer body is a list that is too large.
    const json = await readJsonBody(req, 8_192);
    if (!json.ok) {
      return json.reason === "too_large"
        ? apiError(422, "invalid_timeline")
        : apiError(400, "invalid_request");
    }
    const v = validatePlayResult(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return asTugWrite(ctx, async () => {
      const r = await sendResult(pool, ctx.scope, ctx, id, v.value);
      return r.ok
        ? Response.json(r.value, { status: r.status, headers: { "Cache-Control": "no-store" } })
        : apiError(r.status, r.code);
    });
  },
  { tier: "user" },
);
