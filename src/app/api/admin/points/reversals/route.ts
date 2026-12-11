import { validateReversalBody } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { reversePoints } from "@/server/points/reversals";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateReversalBody(json.body);
    if (!v.ok) {
      return v.field === "reason"
        ? apiError(422, "invalid_reason")
        : apiError(400, "invalid_request");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await reversePoints(pool, ctx.scope, { sub: ctx.sub }, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ entry: r.entry }, { status: r.status, headers: NO_STORE });
  },
  { tier: "admin" },
);
