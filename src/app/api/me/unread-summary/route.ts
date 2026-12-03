import { parseUnreadSummaryQuery } from "@/lib/validate/unread-summary";
import { countMyUnreadMentions } from "@/server/chat/unread-mentions";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { countMyUnreadByKind } from "@/server/notifications/read";

export const dynamic = "force-dynamic";

/**
 * D131: the counts behind the tab title and favicon dot that the chat list does not give. Read only. D132:
 * `notifications` leaves out unread chat_mention rows, because `mentions` (the chat read state) already counts them.
 */
export const GET = withAuth(
  async (req, ctx) => {
    const q = parseUnreadSummaryQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const mentions = await countMyUnreadMentions(
      pool,
      ctx.scope,
      ctx.sub,
      ctx.access,
      ctx.tier,
      q.value.excludeRoom,
    );
    const bell = await countMyUnreadByKind(pool, ctx.scope, ctx.sub, ctx.access);
    const notifications = bell.unread - bell.chatMention;
    return Response.json({ mentions, notifications }, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
