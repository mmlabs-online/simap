import type { ApiErrorBody } from "@/lib/api/error";
import { AI_PROMPT_MAX } from "@/lib/layout-ai/api";
import { parseAiPromptBody, parseAiSizeSaveBody } from "@/lib/validate/layout-ai-run";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { aiRateLimited, takeAiCall } from "@/server/ai/limits";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { saveRoomSize } from "@/server/layout/resize";
import { suggestRoomSize } from "@/server/layout-ai/size";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
/** {w,h,baseVersion} is about 60 bytes; 1 KiB is a generous cap. */
const SAVE_BODY_MAX = 1024;
/** 2,000 code points of up to 4 UTF-8 bytes each, plus the JSON wrapper. */
const BODY_MAX = AI_PROMPT_MAX * 4 + 256;

function withBody(body: ApiErrorBody, status: number): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/** Step 0 and 1 of LAY-08: classify the prompt and suggest a size (Admin). */
export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req, BODY_MAX);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = parseAiPromptBody(json.body);
    if (!v.ok) return withBody({ error: { code: "invalid_request", field: v.field } }, 400);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const limit = await takeAiCall(pool, ctx.scope, "size");
    if (!limit.ok) return aiRateLimited(limit.retryAfterS);
    const r = await suggestRoomSize(
      pool,
      ctx.scope,
      { sub: ctx.sub },
      id,
      { prompt: v.prompt, imageVersion: v.imageVersion },
      req.signal,
    );
    if (r.ok) return Response.json(r.value, { headers: NO_STORE });
    if (r.code === "ai_prompt_invalid") {
      return withBody({ error: { code: r.code, reason: r.reason, runId: r.runId } }, 422);
    }
    return apiError(r.status, r.code);
  },
  { tier: "admin" },
);

/** D116: saves the confirmed room size at once (Admin). */
export const PUT = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req, SAVE_BODY_MAX);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = parseAiSizeSaveBody(json.body);
    if (!v.ok) return withBody({ error: { code: "invalid_request", field: v.field } }, 400);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await saveRoomSize(pool, ctx.scope, ctx.sub, id, v.value);
    if (r.ok) return Response.json(r.value, { headers: NO_STORE });
    if (r.code === "layout_out_of_bounds" && r.min) {
      return withBody({ error: { code: r.code, min: r.min } }, 409);
    }
    return apiError(r.status, r.code);
  },
  { tier: "admin" },
);
