import { validateAiModelsRequest } from "@/lib/validate/ai-settings";
import { aiRateLimited, takeAiCall } from "@/server/ai/limits";
import { resolveAiKey } from "@/server/ai/key-source";
import { curatedModels, listModelsWithFallback } from "@/server/ai/models";
import { createAiProvider } from "@/server/ai/provider";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** POST so the key stays out of URLs. Always 200 for valid input: the provider's list, else the curated one. */
export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateAiModelsRequest(json.body);
    if (!v.ok) {
      if (v.field === "provider") return apiError(422, "invalid_provider");
      if (v.field === "api_key") return apiError(422, "invalid_api_key");
      return apiError(400, "invalid_request");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    if (v.value.apiKey !== undefined) {
      console.error(JSON.stringify({ event: "ai_key_probe", org: ctx.scope.orgId, op: "models" }));
    }
    const limit = await takeAiCall(pool, ctx.scope, "models");
    if (!limit.ok) return aiRateLimited(limit.retryAfterS);
    const key = await resolveAiKey(v.value, ctx.scope, { getDb: () => pool });
    if (!key.ok) {
      if (key.code === "unavailable") return apiError(503, "unavailable");
      return Response.json(curatedModels(v.value.provider, "ai_key_invalid"), {
        headers: NO_STORE,
      });
    }
    const result = await listModelsWithFallback(createAiProvider(key.credential), {
      signal: req.signal,
    });
    return Response.json(result, { headers: NO_STORE });
  },
  { tier: "admin" },
);
