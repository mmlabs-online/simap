import { foldText } from "@/lib/search/fold";
import { parseMentionableQuery } from "@/lib/validate/chat-query";
import { listMentionable } from "@/server/chat/mentionable";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const GET = withAuth(
  async (req, ctx) => {
    const q = parseMentionableQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const members = await listMentionable(pool, ctx.scope, foldText(q.value));
    return Response.json({ members }, { headers: NO_STORE });
  },
  { tier: "user" },
);
