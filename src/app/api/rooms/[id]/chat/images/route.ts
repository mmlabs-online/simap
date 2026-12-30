import {
  CHAT_IMAGE_LIMITS,
  CHAT_IMAGE_TYPES,
  parseChatImageQuery,
  validateChatImage,
  type ChatImageMime,
} from "@/lib/validate/chat-image";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { postImageMessage } from "@/server/chat/images";
import { isMuted } from "@/server/chat/mute-state";
import { checkChatPost } from "@/server/chat/post-check";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readBytes } from "@/server/request/read-bytes";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

// PRE-08 Images: raw body, header checks and image validation before any DB access. No push (an image carries no mention).
export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const q = parseChatImageQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(422, "invalid_request");
    const raw = await readBytes(req, CHAT_IMAGE_LIMITS.maxBytes, CHAT_IMAGE_TYPES);
    if (!raw.ok)
      return apiError(422, raw.reason === "too_large" ? "image_too_large" : "image_invalid");
    const declared = req.headers.get("content-type")!.split(";")[0]!.trim().toLowerCase();
    const v = validateChatImage(raw.bytes, declared as ChatImageMime);
    if (!v.ok) return apiError(422, v.code);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    // D275: before the security check, so a muted post claims no token; the post transaction checks again.
    if (ctx.access !== "super_admin" && (await isMuted(pool, ctx.scope, ctx.sub, new Date()))) {
      return apiError(422, "chat_muted");
    }
    const refusal = await checkChatPost(req, ctx.scope.orgId, ctx.sub);
    if (refusal) {
      const res = apiError(refusal.status, refusal.code);
      if (refusal.status === 429) res.headers.set("Retry-After", String(refusal.retryAfterS));
      return res;
    }
    const r = await postImageMessage(
      pool,
      ctx.scope,
      ctx.sub,
      ctx.access,
      id,
      {
        mime: v.mime,
        width: v.width,
        height: v.height,
        bytes: Buffer.from(v.bytes.buffer, v.bytes.byteOffset, v.bytes.byteLength),
      },
      q.requestId,
    );
    if (!r.ok) {
      const res = apiError(r.status, r.code);
      if (r.status === 429) res.headers.set("Retry-After", String(r.retryAfterS ?? 1));
      return res;
    }
    return Response.json(
      { message: r.value.message },
      { status: r.value.replay ? 200 : 201, headers: NO_STORE },
    );
  },
  { tier: "user" },
);
