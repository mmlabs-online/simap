import type { ApiErrorBody } from "@/lib/api/error";
import { validateKudosBody } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { sendKudos } from "@/server/points/kudos";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateKudosBody(json.body);
    if (!v.ok) {
      return v.field === "body"
        ? apiError(400, "invalid_request")
        : apiError(422, "invalid_reason");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await sendKudos(pool, ctx.scope, { sub: ctx.sub, access: ctx.access }, v.value);
    if (r.ok) return Response.json(r.value, { status: r.status, headers: NO_STORE });
    if (r.code === "kudos_budget" || r.code === "kudos_pair_limit") {
      const body: ApiErrorBody =
        r.code === "kudos_budget"
          ? { error: { code: r.code, cap: r.cap, remaining: 0 } }
          : { error: { code: r.code, cap: r.cap } };
      return Response.json(body, { status: 422, headers: NO_STORE });
    }
    return apiError(r.status, r.code);
  },
  { tier: "user" },
);
