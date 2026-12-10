import { inspectAudio } from "@/lib/music/audio";
import { MUSIC_LIMITS } from "@/lib/music/types";
import { UPLOAD_CONTENT_TYPES, validateUploadQuery } from "@/lib/validate/music";
import { getPool } from "@/server/db/pool";
import { getDrive } from "@/server/drive/drive";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { listTracks, uploadTrack } from "@/server/music/library";
import { readBytes } from "@/server/request/read-bytes";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

// Any member reads the library (the lounge needs it); only an Admin sees hidden tracks (PRE-13).
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const out = await listTracks(pool, ctx.scope, {
      includeHidden: ctx.tier === "admin",
      sub: ctx.sub,
    });
    return Response.json(out, { headers: NO_STORE });
  },
  { tier: "user" },
);

// tier "user" + Admin check: a non-Admin gets a domain 422, never the wrapper's 403 (R7). Every refusal below comes
// before getPool and the service, so a refused upload touches neither the DB nor Drive.
export const POST = withAuth(
  async (req, ctx) => {
    if (ctx.tier !== "admin") return apiError(422, "not_allowed");
    const q = validateUploadQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(q.status, q.code);
    const body = await readBytes(req, MUSIC_LIMITS.fileBytes, UPLOAD_CONTENT_TYPES);
    if (!body.ok)
      return apiError(422, body.reason === "too_large" ? "audio_too_large" : "audio_invalid");
    const audio = inspectAudio(body.bytes);
    if (!audio.ok) return apiError(422, audio.code);
    if (audio.durationMs > MUSIC_LIMITS.durationMs) return apiError(422, "audio_too_long");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await uploadTrack(pool, getDrive, ctx.scope, ctx.sub, {
      bytes: body.bytes,
      format: audio.format,
      durationMs: audio.durationMs,
      title: q.value.title,
      artist: q.value.artist,
    });
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { status: 201, headers: NO_STORE });
  },
  { tier: "user" },
);
