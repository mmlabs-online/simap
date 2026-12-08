import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { getDrive } from "@/server/drive/drive";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { IMAGE_VARY } from "@/server/map-items/image";
import { getTrackAudio } from "@/server/music/library";

export const dynamic = "force-dynamic";

const CONTENT_TYPE = { mp3: "audio/mpeg", mp4: "audio/mp4" } as const;
const AUDIO_HEADERS = {
  "Cache-Control": "private, no-cache",
  "X-Content-Type-Options": "nosniff",
  Vary: IMAGE_VARY,
};

// Any member may play shown tracks; only an Admin gets a hidden one (PRE-13). Content-Type comes from the stored
// format, never from Drive. Range is ignored: the client plays from a blob URL.
export const GET = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await getTrackAudio(pool, getDrive, ctx.scope, id, {
      isAdmin: ctx.tier === "admin",
      ifNoneMatch: req.headers.get("if-none-match"),
      signal: req.signal,
    });
    if (!r.ok) return apiError(r.status, r.code);
    const v = r.value;
    if (v.kind === "not_modified") {
      return new Response(null, { status: 304, headers: { ...AUDIO_HEADERS, ETag: v.etag } });
    }
    return new Response(v.body, {
      status: 200,
      headers: {
        ...AUDIO_HEADERS,
        ETag: v.etag,
        "Content-Type": CONTENT_TYPE[v.format],
        "Content-Length": String(v.sizeBytes),
        "Content-Disposition": "inline",
        "Content-Security-Policy": "sandbox",
        "Accept-Ranges": "none",
      },
    });
  },
  { tier: "user" },
);
