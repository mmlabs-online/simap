import { createHash } from "node:crypto";
import type { ApiErrorBody } from "@/lib/api/error";
import { PLAN_IMAGE_LIMITS } from "@/lib/validate/plan-image";
import { PLAN_SUGGEST_BODY_MAX, parsePlanSuggestBody } from "@/lib/validate/plan-suggest";
import { validateStaticImage } from "@/lib/validate/static-image";
import { aiRateLimited } from "@/server/ai/limits";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { suggestNewRoom } from "@/server/layout-ai/plan-suggest";
import { readJsonBody } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function withBody(body: ApiErrorBody, status: number): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/**
 * LAY-08 phase 3 (D203): suggest code, name and size for a new room from a floor plan (Admin). Base64 JSON body
 * `{ prompt, image: { type, data } }`. Every input check (400, 422) comes before the pool, the limiter, the provider and
 * any row. The image is validated and stripped like `PUT plan-image`, then only sent to the model and hashed.
 */
export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJsonBody(req, PLAN_SUGGEST_BODY_MAX);
    if (!json.ok) {
      return json.reason === "too_large"
        ? apiError(422, "image_too_large")
        : withBody({ error: { code: "invalid_request", field: "body" } }, 400);
    }
    const v = parsePlanSuggestBody(json.body);
    if (!v.ok) {
      return v.status === 400
        ? withBody({ error: { code: "invalid_request", field: v.field } }, 400)
        : apiError(422, v.code);
    }
    const img = validateStaticImage(v.bytes, v.type, PLAN_IMAGE_LIMITS);
    if (!img.ok) return apiError(422, img.code);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const bytes = Buffer.from(img.bytes.buffer, img.bytes.byteOffset, img.bytes.byteLength);
    const r = await suggestNewRoom(
      pool,
      ctx.scope,
      { sub: ctx.sub },
      {
        prompt: v.prompt,
        image: {
          mediaType: img.mime,
          bytes,
          width: img.width,
          height: img.height,
          sha256: createHash("sha256").update(bytes).digest(),
        },
      },
      req.signal,
    );
    if (r.ok) return Response.json(r.value, { headers: NO_STORE });
    if (r.code === "ai_rate_limited") return aiRateLimited(r.retryAfterS);
    if (r.code === "ai_prompt_invalid") {
      return withBody({ error: { code: r.code, reason: r.reason, runId: r.runId } }, 422);
    }
    return apiError(r.status, r.code);
  },
  { tier: "admin" },
);
