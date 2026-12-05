import type { ApiErrorBody } from "@/lib/api/error";
import { parsePng } from "@/lib/validate/png";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import {
  isWardrobeTemplateSize,
  validateWardrobeReplaceQuery,
} from "@/lib/validate/wardrobe-upload";
import { WARDROBE_LIMITS } from "@/lib/wardrobe/types";
import { getPool } from "@/server/db/pool";
import { getDrive } from "@/server/drive/drive";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readBytes } from "@/server/request/read-bytes";
import { getWardrobeSheet, replaceWardrobeSheet } from "@/server/wardrobe/sheet";

export const dynamic = "force-dynamic";

const SHEET_HEADERS = {
  "Cache-Control": "private, no-cache",
  "X-Content-Type-Options": "nosniff",
};

export const GET = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await getWardrobeSheet(
      pool,
      getDrive,
      ctx.scope,
      id,
      req.headers.get("if-none-match"),
    );
    if (!r.ok) return apiError(r.status, r.code);
    if (r.value.kind === "not_modified") {
      return new Response(null, { status: 304, headers: { ...SHEET_HEADERS, ETag: r.value.etag } });
    }
    return new Response(r.value.bytes as BodyInit, {
      status: 200,
      headers: {
        ...SHEET_HEADERS,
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

const refusal = (status: number, code: ApiErrorBody["error"]["code"], cells?: string[]) =>
  cells
    ? Response.json({ error: { code, cells } } satisfies ApiErrorBody, {
        status,
        headers: { "Cache-Control": "no-store" },
      })
    : apiError(status as 422, code);

/**
 * Replace an uploaded item's sheet (VIS-07, D-J): raw PNG body, `licence=confirmed` only. Every refusal before the
 * service is decided before the pool or Drive is touched; 401/403 come only from `withAuth` (R7).
 */
export const PUT = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const q = validateWardrobeReplaceQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(q.status, q.code);
    const body = await readBytes(req, WARDROBE_LIMITS.sheetBytes, "image/png");
    if (!body.ok) {
      if (body.reason === "read") return apiError(400, "invalid_request");
      return apiError(422, body.reason === "too_large" ? "image_too_large" : "image_not_png");
    }
    const png = parsePng(body.bytes);
    if (!png.ok) return apiError(422, "image_not_png");
    if (!isWardrobeTemplateSize(png.width, png.height)) return apiError(422, "image_bad_size");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await replaceWardrobeSheet(pool, getDrive, ctx.scope, ctx.sub, id, body.bytes);
    if (!r.ok) return refusal(r.status, r.code, r.cells);
    return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "admin" },
);
