import { validateStatus } from "@/lib/validate/presence";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { setPresenceStatus } from "@/server/presence/presence";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** PRE-10: set or clear the caller's own presence status. */
export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateStatus(json.body);
    if (!v.ok) {
      return v.field === "status"
        ? apiError(422, "invalid_status")
        : apiError(400, "invalid_request");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await setPresenceStatus(pool, ctx.scope, ctx.sub, v.value.status);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ presence: r.value }, { headers: NO_STORE });
  },
  { tier: "user" },
);
