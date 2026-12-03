import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { getRealtime } from "@/server/realtime";
import { roomInOrg } from "@/server/realtime/room";
import { openRoomStream } from "@/server/realtime/stream";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * D93: Server-Sent Events with room signals only (`{kind}`), no data. Every check happens before the stream opens;
 * this handler answers only 404 / 503 itself, the 401 / 403 codes come from the wrapper (R7).
 */
export const GET = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    if (!(await roomInOrg(pool, ctx.scope, ctx.tier, id))) return apiError(404, "not_found");
    const rt = getRealtime();
    if (!rt || !(await rt.listener.ensureUp(3000))) return apiError(503, "unavailable");
    const stream = openRoomStream({
      hub: rt.hub,
      scope: ctx.scope,
      roomId: id,
      callerSub: ctx.sub,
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
