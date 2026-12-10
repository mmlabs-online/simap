import { inspectAudio } from "@/lib/music/audio";
import { MUSIC_LIMITS } from "@/lib/music/types";
import {
  MEMBER_UPLOAD_CONTENT_TYPES,
  parseUploadQuery,
  uploadFields,
  uploadLicence,
} from "@/lib/validate/music";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { getDrive } from "@/server/drive/drive";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { reserveLoungeUpload } from "@/server/music/lounge";
import { uploadToLounge } from "@/server/music/lounge-upload";
import { readMusic } from "@/server/music/playback";
import { readBytes } from "@/server/request/read-bytes";

export const dynamic = "force-dynamic";

/**
 * A member checked in to a lounge uploads an MP3 that joins the org library and the queue (PRE-15, OQ-180). Order: wrapper
 * (401/403 only), room id 404, query shape 400, then the add refusals (preflight, which holds a queue slot), licence,
 * title and artist, the body and audio checks, `library_full`, `member_quota`. Nothing is read from the body, written
 * to Drive or the DB before the preflight and the licence pass. Every refusal is a domain 4xx (R7); the reservation
 * is released on every exit.
 */
export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const q = parseUploadQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(q.status, q.code);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const res = await reserveLoungeUpload(pool, ctx.scope, ctx.sub, ctx.access, ctx.tier, id);
    if (!res.ok) return apiError(res.status, res.code);
    const reservation = res.value;
    try {
      const l = uploadLicence(q.value.licence);
      if (!l.ok) return apiError(l.status, l.code);
      const f = uploadFields(q.value);
      if (!f.ok) return apiError(f.status, f.code);
      const body = await readBytes(req, MUSIC_LIMITS.fileBytes, MEMBER_UPLOAD_CONTENT_TYPES);
      if (!body.ok)
        return apiError(422, body.reason === "too_large" ? "audio_too_large" : "audio_invalid");
      const audio = inspectAudio(body.bytes);
      if (!audio.ok) return apiError(422, audio.code);
      if (audio.format !== "mp3") return apiError(422, "audio_invalid");
      if (audio.durationMs > MUSIC_LIMITS.durationMs) return apiError(422, "audio_too_long");
      const r = await uploadToLounge(pool, getDrive, ctx.scope, ctx.sub, id, reservation, {
        bytes: body.bytes,
        durationMs: audio.durationMs,
        title: f.value.title,
        artist: f.value.artist,
      });
      if (!r.ok) return apiError(r.status, r.code);
      let { state } = r.value;
      if (!state) {
        // Not (or no longer) a lounge, or disabled: answer with the room's current state (the track is in the library).
        const cur = await readMusic(pool, ctx.scope, ctx.tier, id);
        if (!cur.ok) return apiError(cur.status, cur.code);
        state = cur.value;
      }
      return Response.json(
        { track: r.value.track, state },
        { status: 201, headers: { "Cache-Control": "no-store" } },
      );
    } finally {
      reservation.release();
    }
  },
  { tier: "user" },
);
