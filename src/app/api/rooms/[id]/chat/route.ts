import { after } from "next/server";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { checkChatMentions, normalizeChatBody, parseChatPost } from "@/lib/validate/chat";
import { parseChatListQuery } from "@/lib/validate/chat-query";
import { listMessages, postMessage } from "@/server/chat/chat";
import { isMuted } from "@/server/chat/mute-state";
import { checkChatPost } from "@/server/chat/post-check";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { sendMentionPushes } from "@/server/push/send";
import { readJson } from "@/server/request/read-json";
import { getChatCheckConfig } from "@/server/turnstile/config";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const GET = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const q = parseChatListQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await listMessages(pool, ctx.scope, ctx.sub, ctx.access, ctx.tier, id, q.value);
    if (!r.ok) return apiError(r.status, r.code);
    const check = getChatCheckConfig();
    const value = "siteKey" in check ? { ...r.value, postCheckSiteKey: check.siteKey } : r.value;
    return Response.json(value, { headers: NO_STORE });
  },
  { tier: "user" },
);

export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req, 8192);
    if (!json.ok) return apiError(400, "invalid_request");
    const p = parseChatPost(json.body);
    if (!p.ok) return apiError(400, "invalid_request");
    const body = normalizeChatBody(p.raw);
    if (!body.ok) return apiError(422, "invalid_message");
    const m = checkChatMentions(body.value, p.mentions);
    if (!m.ok) return apiError(422, m.code);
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
    const r = await postMessage(
      pool,
      ctx.scope,
      ctx.sub,
      ctx.access,
      id,
      body.value,
      new Date(),
      m.value,
    );
    if (!r.ok) {
      const res = apiError(r.status, r.code);
      if (r.status === 429) res.headers.set("Retry-After", String(r.retryAfterS ?? 1));
      return res;
    }
    const msg = r.value;
    const mentions = msg.mentions ?? [];
    if (mentions.some((x) => x.memberId !== msg.author.memberId)) {
      // After the response and after commit; best effort, never fails or delays the post (PRE-08, D105).
      after(() =>
        sendMentionPushes(
          {
            scope: ctx.scope,
            messageId: msg.id,
            roomId: id,
            authorMemberId: msg.author.memberId,
            senderName: msg.author.displayName,
            body: body.value,
            mentionedMemberIds: mentions.map((x) => x.memberId),
          },
          { db: pool },
        ),
      );
    }
    return Response.json({ message: msg }, { status: 201, headers: NO_STORE });
  },
  { tier: "user" },
);
