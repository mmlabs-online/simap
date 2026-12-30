import { isCanonicalUuid } from "@/lib/validate/uuid";
import { endMute } from "@/server/chat/mute-vote";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";

export const dynamic = "force-dynamic";

// SIM-309.2: an Admin ends a member's chat mute early. A repeat writes nothing, so there is no request limit.
export const DELETE = withAuth<{ memberId: string }>(
  async (_req, ctx, route) => {
    const { memberId } = await route.params;
    if (!isCanonicalUuid(memberId)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await endMute(pool, ctx.scope, ctx.sub, memberId);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "admin" },
);
