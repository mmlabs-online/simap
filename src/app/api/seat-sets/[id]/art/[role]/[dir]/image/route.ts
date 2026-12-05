import { MAP_ITEM_LIMITS } from "@/lib/map-items/types";
import { seatSetArtRole, seatSetImageFits } from "@/lib/seat-sets/art";
import { artDir } from "@/lib/validate/map-item";
import { parsePng } from "@/lib/validate/png";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { getDrive } from "@/server/drive/drive";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { IMAGE_VARY } from "@/server/map-items/image";
import { readBytes } from "@/server/request/read-bytes";
import { getSeatSetImage, removeSeatSetImage, setSeatSetImage } from "@/server/seat-sets/art";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const IMAGE_HEADERS = {
  "Cache-Control": "private, no-cache",
  "X-Content-Type-Options": "nosniff",
  Vary: IMAGE_VARY,
};

type Params = { id: string; role: string; dir: string };

/** Path params, or null (404). The id must be a canonical uuid, the role desk or chair, the dir n, e, s or w. */
async function parseParams(route: { params: Promise<Params> }) {
  const { id, role, dir } = await route.params;
  const r = seatSetArtRole(role);
  const d = artDir(dir);
  return isCanonicalUuid(id) && r !== null && d !== null ? { id, role: r, dir: d } : null;
}

export const PUT = withAuth<Params>(
  async (req, ctx, route) => {
    const p = await parseParams(route);
    if (!p) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readBytes(req, MAP_ITEM_LIMITS.imageBytes, "image/png");
    if (!body.ok) {
      return apiError(422, body.reason === "too_large" ? "image_too_large" : "image_not_png");
    }
    const png = parsePng(body.bytes);
    if (!png.ok) return apiError(422, png.code);
    // The size depends on role and direction only (a set's desk and chair items are fixed size), so no DB read.
    if (!seatSetImageFits(p.role, p.dir, png)) return apiError(422, "image_bad_size");
    const r = await setSeatSetImage(
      pool,
      getDrive,
      ctx.scope,
      ctx.sub,
      p.id,
      p.role,
      p.dir,
      body.bytes,
    );
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "admin" },
);

export const DELETE = withAuth<Params>(
  async (_req, ctx, route) => {
    const p = await parseParams(route);
    if (!p) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await removeSeatSetImage(pool, getDrive, ctx.scope, ctx.sub, p.id, p.role, p.dir);
    if (!r.ok) return apiError(r.status, r.code);
    return new Response(null, { status: 204, headers: NO_STORE });
  },
  { tier: "admin" },
);

export const GET = withAuth<Params>(
  async (req, ctx, route) => {
    const p = await parseParams(route);
    if (!p) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await getSeatSetImage(
      pool,
      getDrive,
      ctx.scope,
      p.id,
      p.role,
      p.dir,
      req.headers.get("if-none-match"),
    );
    if (!r.ok) return apiError(r.status, r.code);
    if (r.value.kind === "not_modified") {
      return new Response(null, { status: 304, headers: { ...IMAGE_HEADERS, ETag: r.value.etag } });
    }
    return new Response(r.value.bytes as BodyInit, {
      status: 200,
      headers: {
        ...IMAGE_HEADERS,
        ETag: r.value.etag,
        "Content-Type": "image/png",
        "Content-Disposition": "inline",
        "Content-Security-Policy": "sandbox",
        "Content-Length": String(r.value.bytes.byteLength),
      },
    });
  },
  { tier: "user" },
);
