import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { myMemberId } from "@/server/notifications/read";
import { getRealtime } from "@/server/realtime";
import { openMemberStream } from "@/server/realtime/stream";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * NTF-01 / D93: Server-Sent Events with the caller's own notification signals (`{kind}`), no data. The member comes
 * from the verified token (org and sub), never from the request. Clients must ignore unknown `kind` values. Every
 * check happens before the stream opens; this handler answers only 404 / 503 itself, the 401 / 403 codes come from
 * the wrapper (R7).
 */
export const GET = withAuth(
  async (req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const memberId = await myMemberId(pool, ctx.scope, ctx.sub, ctx.access);
    if (memberId === null) return apiError(404, "not_found");
    const rt = getRealtime();
    if (!rt || !(await rt.listener.ensureUp(3000))) return apiError(503, "unavailable");
    const stream = openMemberStream({
      hub: rt.hub,
      scope: ctx.scope,
      memberId,
      expiresAt: ctx.expiresAt,
      now: Date.now,
      setTimer: setTimeout,
      clearTimer: (t) => clearTimeout(t as never),
      signal: req.signal,
    });
    if (!stream) return apiError(503, "unavailable");
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  },
  { tier: "user" },
);
