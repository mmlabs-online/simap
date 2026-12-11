import { isMessageId } from "@/lib/validate/chat-query";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { readChatImage } from "@/server/chat/images";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";

export const dynamic = "force-dynamic";

// Profile-photo headers plus a long private cache: the bytes of a message never change (PRE-08 Images).
const IMAGE_HEADERS = {
  "Cache-Control": "private, max-age=604800, immutable",
  "X-Content-Type-Options": "nosniff",
};

export const GET = withAuth<{ id: string; messageId: string }>(
  async (req, ctx, route) => {
    const { id, messageId } = await route.params;
    if (!isCanonicalUuid(id) || !isMessageId(messageId)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await readChatImage(
      pool,
      ctx.scope,
      ctx.tier,
      id,
      messageId,
      req.headers.get("if-none-match"),
    );
    if (!r.ok) return apiError(r.status, r.code);
    if (r.value.kind === "not_modified") {
      return new Response(null, { status: 304, headers: { ...IMAGE_HEADERS, ETag: r.value.etag } });
    }
    return new Response(r.value.bytes as BodyInit, {
      status: 200,
      headers: {
        ...IMAGE_HEADERS,
        ETag: r.value.etag,
        "Content-Type": r.value.mime,
        "Content-Disposition": "inline",
        "Content-Security-Policy": "sandbox",
        "Content-Length": String(r.value.bytes.byteLength),
      },
    });
  },
  { tier: "user" },
);
