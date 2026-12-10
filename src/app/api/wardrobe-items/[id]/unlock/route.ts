import { isCanonicalUuid } from "@/lib/validate/uuid";
import { validateUnlockBody } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { unlockItem } from "@/server/points/unlock";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** PTS-09: spend points to unlock a priced item. Every refusal is decided inside the service before any write (R7). */
export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req, 1024);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateUnlockBody(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await unlockItem(pool, ctx.scope, { sub: ctx.sub, access: ctx.access }, id, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { status: r.status, headers: NO_STORE });
  },
  { tier: "user" },
);
