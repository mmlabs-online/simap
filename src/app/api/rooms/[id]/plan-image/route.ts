import {
  PLAN_IMAGE_LIMITS,
  PLAN_IMAGE_TYPES,
  parsePlanOpacity,
  type PlanImageMime,
} from "@/lib/validate/plan-image";
import { validateStaticImage } from "@/lib/validate/static-image";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import {
  readPlanImage,
  removePlanImage,
  setPlanImage,
  setPlanOpacity,
} from "@/server/layout/plan-image";
import { readBytes } from "@/server/request/read-bytes";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const IMAGE_HEADERS = {
  "Cache-Control": "private, no-cache",
  "X-Content-Type-Options": "nosniff",
};

// LAY-08 phase 2: Admin only. Never a public link and never a token in a URL.
// PUT: raw body, header checks and image validation before any DB access.
export const PUT = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const raw = await readBytes(req, PLAN_IMAGE_LIMITS.maxBytes, PLAN_IMAGE_TYPES);
    if (!raw.ok)
      return apiError(422, raw.reason === "too_large" ? "image_too_large" : "image_invalid");
    const declared = req.headers.get("content-type")!.split(";")[0]!.trim().toLowerCase();
    const v = validateStaticImage(raw.bytes, declared as PlanImageMime, PLAN_IMAGE_LIMITS);
    if (!v.ok) return apiError(422, v.code);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await setPlanImage(pool, ctx.scope, ctx.sub, id, {
      mime: v.mime,
      width: v.width,
      height: v.height,
      bytes: Buffer.from(v.bytes.buffer, v.bytes.byteOffset, v.bytes.byteLength),
    });
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "admin" },
);

export const GET = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await readPlanImage(pool, ctx.scope, id, req.headers.get("if-none-match"));
    if (!r.ok) return apiError(r.status, r.code);
    if (r.value.kind === "not_modified") {
      return new Response(null, { status: 304, headers: { ...IMAGE_HEADERS, ETag: r.value.etag } });
    }
    return new Response(r.value.bytes as BodyInit, {
      status: 200,
      headers: {
        ...IMAGE_HEADERS,
        ETag: r.value.etag,
        "Content-Type": r.value.mime,
        "Content-Disposition": "inline",
        "Content-Security-Policy": "sandbox",
        "Content-Length": String(r.value.bytes.byteLength),
      },
    });
  },
  { tier: "admin" },
);

export const PATCH = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readJson(req, 256);
    if (!body.ok) return apiError(400, "invalid_request");
    const v = parsePlanOpacity(body.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const r = await setPlanOpacity(pool, ctx.scope, id, v.opacity);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: NO_STORE });
  },
  { tier: "admin" },
);

export const DELETE = withAuth<{ id: string }>(
  async (_req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await removePlanImage(pool, ctx.scope, ctx.sub, id);
    if (!r.ok) return apiError(r.status, r.code);
    return new Response(null, { status: 204, headers: NO_STORE });
  },
  { tier: "admin" },
);
