import { parseMuteVoteStart } from "@/lib/validate/chat";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { limitMuteVotes } from "@/server/chat/mute-limit";
import { startMuteVote } from "@/server/chat/mute-vote";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

// PRE-08 *Vote to mute* (D275): start a vote about the author of a message of this room.
export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req, 1024);
    if (!json.ok) return apiError(400, "invalid_request");
    const p = parseMuteVoteStart(json.body);
    if (!p.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const limited = limitMuteVotes(ctx.scope.orgId, ctx.sub);
    if (limited) return limited;
    const r = await startMuteVote(pool, ctx.scope, ctx.sub, ctx.access, ctx.tier, id, p.messageId);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ mute: r.value }, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
