import { parseEmoteSend } from "@/lib/validate/emote";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { sendEmote } from "@/server/emotes/emotes";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { getEmotes } from "@/server/realtime/emotes";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req, 256);
    if (!json.ok) return apiError(400, "invalid_request");
    const p = parseEmoteSend(json.body);
    if (!p.ok) return apiError(p.code === "invalid_emote" ? 422 : 400, p.code);
    // PRE-11: decided before any database work; a refused attempt shows nothing.
    const rate = getEmotes().limiter.check(ctx.scope.orgId, ctx.sub);
    if (!rate.ok) {
      const res = apiError(429, "too_many_emotes");
      res.headers.set("Retry-After", String(rate.retryAfterS));
      return res;
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await sendEmote(
      pool,
      ctx.scope,
      ctx.sub,
      ctx.access,
      ctx.tier,
      id,
      p.value,
      new Date(),
    );
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "user" },
);
