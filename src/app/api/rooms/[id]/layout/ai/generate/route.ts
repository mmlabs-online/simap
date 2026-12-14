import type { ApiErrorBody } from "@/lib/api/error";
import { parseAiGenerateBody } from "@/lib/validate/layout-ai-run";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { aiRateLimited, checkAiGenerate } from "@/server/ai/limits";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { generateRoomLayout } from "@/server/layout-ai/generate";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
/** A run id plus 5 entries of 200 code points (up to 4 UTF-8 bytes each, or 6 as \uXXXX escapes) fits well within 8 KiB. */
const BODY_MAX = 8_192;

function withBody(body: ApiErrorBody, status: number): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/** Step 2 of LAY-08: generate an unsaved layout draft from a checked size run (Admin). */
export const POST = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const json = await readJson(req, BODY_MAX);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = parseAiGenerateBody(json.body);
    if (!v.ok) return withBody({ error: { code: "invalid_request", field: v.field } }, 400);
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const limit = await checkAiGenerate(pool, ctx.scope);
    if (!limit.ok) return aiRateLimited(limit.retryAfterS);
    const r = await generateRoomLayout(
      pool,
      ctx.scope,
      { sub: ctx.sub },
      id,
      { runId: v.runId, tried: v.tried, imageVersion: v.imageVersion },
      req.signal,
    );
    if (r.ok) return Response.json(r.value, { headers: NO_STORE });
    if (r.code === "layout_out_of_bounds") {
      return withBody({ error: { code: r.code, min: r.min } }, 409);
    }
    return apiError(r.status, r.code);
  },
  { tier: "admin" },
);
