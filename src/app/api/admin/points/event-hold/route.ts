import { validateEventHoldBody } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { holdAllCookies, readEventHold } from "@/server/points/event-hold";
import { readJson } from "@/server/request/read-json";
import { settleXidachQuietly } from "@/server/xidach/settle";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return Response.json({ hold: await readEventHold(pool, ctx.scope) }, { headers: NO_STORE });
  },
  { tier: "admin" },
);

export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateEventHoldBody(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    // GAM-17: overdue xì dách rounds pay first; one still open or running then refuses the hold.
    await settleXidachQuietly(pool, ctx.scope, "all");
    const r = await holdAllCookies(pool, ctx.scope, { sub: ctx.sub }, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ hold: r.hold }, { status: r.status, headers: NO_STORE });
  },
  { tier: "admin" },
);
