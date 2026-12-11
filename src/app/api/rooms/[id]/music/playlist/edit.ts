import { atLeast } from "@/lib/auth/tier";
import type { PlaylistEdit } from "@/lib/music/playlist";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { editPlaylist } from "@/server/music/playlist";
import { readJson } from "@/server/request/read-json";

/**
 * A playlist edit route (PRE-14). Check order (R7): the wrapper, Admin (else 422 `not_allowed`, before any DB or
 * memory access), the room id (and the track id on DELETE), the body, the pool, then the domain.
 */
export function playlistRoute(o: {
  needsBody: boolean;
  trackParam?: boolean;
  parse(body: unknown, trackId: string | undefined): PlaylistEdit | null;
}) {
  return withAuth<{ id: string; trackId?: string }>(
    async (req, ctx, route) => {
      if (!atLeast(ctx.tier, "admin")) return apiError(422, "not_allowed");
      const { id, trackId } = await route.params;
      if (!isCanonicalUuid(id)) return apiError(404, "not_found");
      if (o.trackParam && !isCanonicalUuid(trackId)) return apiError(404, "not_found");
      let body: unknown = undefined;
      if (o.needsBody) {
        const j = await readJson(req);
        if (!j.ok) return apiError(400, "invalid_request");
        body = j.body;
      }
      const edit = o.parse(body, trackId);
      if (!edit) return apiError(400, "invalid_request");
      const pool = getPool();
      if (!pool) return apiError(503, "unavailable");
      const r = await editPlaylist(pool, ctx.scope, ctx.sub, id, edit);
      if (!r.ok) return apiError(r.status, r.code);
      return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
    },
    { tier: "user" },
  );
}
