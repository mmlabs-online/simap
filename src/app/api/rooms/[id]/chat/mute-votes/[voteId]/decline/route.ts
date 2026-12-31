import { isCanonicalUuid } from "@/lib/validate/uuid";
import { limitMuteVotes } from "@/server/chat/mute-limit";
import { declineMuteVote } from "@/server/chat/mute-vote";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";

export const dynamic = "force-dynamic";

// PRE-08 *Vote to mute* (D277): decline a vote of this room. No body.
export const POST = withAuth<{ id: string; voteId: string }>(
  async (_req, ctx, route) => {
    const { id, voteId } = await route.params;
    if (!isCanonicalUuid(id) || !isCanonicalUuid(voteId)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const limited = limitMuteVotes(ctx.scope.orgId, ctx.sub);
    if (limited) return limited;
    const r = await declineMuteVote(pool, ctx.scope, ctx.sub, ctx.access, ctx.tier, id, voteId);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ mute: r.value }, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
