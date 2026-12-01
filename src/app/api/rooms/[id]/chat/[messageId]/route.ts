import { isCanonicalUuid } from "@/lib/validate/uuid";
import { isMessageId } from "@/lib/validate/chat-query";
import { deleteMessage } from "@/server/chat/chat";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const DELETE = withAuth<{ id: string; messageId: string }>(
  async (_req, ctx, route) => {
    const { id, messageId } = await route.params;
    if (!isCanonicalUuid(id) || !isMessageId(messageId)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await deleteMessage(pool, ctx.scope, ctx.sub, ctx.access, ctx.tier, id, messageId);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ message: r.value }, { headers: NO_STORE });
  },
  { tier: "user" },
);
