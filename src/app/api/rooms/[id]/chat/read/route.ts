import { isCanonicalUuid } from "@/lib/validate/uuid";
import { parseMarkRead } from "@/lib/validate/chat";
import { markRead } from "@/server/chat/chat";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req, 256);
    if (!json.ok) return apiError(400, "invalid_request");
    const p = parseMarkRead(json.body);
    if (!p.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await markRead(pool, ctx.scope, ctx.sub, ctx.access, ctx.tier, id, p.lastReadId);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "user" },
);
