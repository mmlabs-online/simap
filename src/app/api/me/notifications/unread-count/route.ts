import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { countMyUnreadByKind } from "@/server/notifications/read";

export const dynamic = "force-dynamic";

export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const { unread, chatMention } = await countMyUnreadByKind(pool, ctx.scope, ctx.sub, ctx.access);
    return Response.json({ unread, chatMention }, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
