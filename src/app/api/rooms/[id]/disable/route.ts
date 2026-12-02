import { atLeast } from "@/lib/auth/tier";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { disableRoom } from "@/server/rooms/disable";

export const dynamic = "force-dynamic";

/** Admin only (ROO-03). A Manager passes the wrapper and gets a domain refusal, before any DB access (R7). */
export const POST = withAuth<{ id: string }>(
  async (_req, ctx, route) => {
    if (!atLeast(ctx.tier, "admin")) return apiError(422, "not_allowed");
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await disableRoom(pool, ctx.scope, ctx.sub, id);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "manager" },
);
