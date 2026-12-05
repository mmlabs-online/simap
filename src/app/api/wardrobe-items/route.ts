import type { ApiErrorBody } from "@/lib/api/error";
import { validateWardrobeCreateQuery } from "@/lib/validate/wardrobe-upload";
import { WARDROBE_LIMITS } from "@/lib/wardrobe/types";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { getDrive } from "@/server/drive/drive";
import { readBytes } from "@/server/request/read-bytes";
import { checkSheetBytes, createWardrobeItem } from "@/server/wardrobe/sheet";
import { listWardrobeItems } from "@/server/wardrobe/wardrobe";

export const dynamic = "force-dynamic";

export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return Response.json(await listWardrobeItems(pool, ctx.scope), {
      headers: { "Cache-Control": "no-store" },
    });
  },
  { tier: "user" },
);

/**
 * Upload create (VIS-07): raw PNG body, metadata in the query. Every refusal below is decided before the pool or Drive
 * is touched; 401/403 come only from `withAuth` (R7).
 */
export const POST = withAuth(
  async (req, ctx) => {
    const q = validateWardrobeCreateQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(q.status, q.code);
    const body = await readBytes(req, WARDROBE_LIMITS.sheetBytes, "image/png");
    if (!body.ok) {
      if (body.reason === "read") return apiError(400, "invalid_request");
      return apiError(422, body.reason === "too_large" ? "image_too_large" : "image_not_png");
    }
    const check = checkSheetBytes(body.bytes, q.value.slot, q.value.recolourable);
    if (!check.ok) {
      if (!check.cells) return apiError(422, check.code);
      return Response.json(
        { error: { code: check.code, cells: check.cells } } satisfies ApiErrorBody,
        {
          status: 422,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await createWardrobeItem(pool, getDrive, ctx.scope, ctx.sub, q.value, body.bytes);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { status: 201, headers: { "Cache-Control": "no-store" } });
  },
  { tier: "admin" },
);
