import { atLeast } from "@/lib/auth/tier";
import type { Control } from "@/lib/music/playback";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { controlJukebox } from "@/server/music/playback";
import { readJson } from "@/server/request/read-json";

/**
 * A jukebox control route (PRE-14). Check order (R7): the wrapper, Admin (else 422 `not_allowed`, before any DB or
 * memory access), the room id, the body, the pool, then the domain. `tier: "user"` lets a User reach the 422.
 */
export function controlRoute(parse: (body: unknown) => Control | null, needsBody: boolean) {
  return withAuth<{ id: string }>(
    async (req, ctx, route) => {
      if (!atLeast(ctx.tier, "admin")) return apiError(422, "not_allowed");
      const { id } = await route.params;
      if (!isCanonicalUuid(id)) return apiError(404, "not_found");
      let body: unknown = undefined;
      if (needsBody) {
        const j = await readJson(req);
        if (!j.ok) return apiError(400, "invalid_request");
        body = j.body;
      }
      const control = parse(body);
      if (!control) return apiError(400, "invalid_request");
      const pool = getPool();
      if (!pool) return apiError(503, "unavailable");
      const r = await controlJukebox(pool, ctx.scope, id, control);
      if (!r.ok) return apiError(r.status, r.code);
      return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
    },
    { tier: "user" },
  );
}
