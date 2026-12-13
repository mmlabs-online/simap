import { aiFailureStatus } from "@/lib/ai/failure";
import { validateAiTestRequest } from "@/lib/validate/ai-settings";
import { aiRateLimited, takeAiCall } from "@/server/ai/limits";
import { resolveAiKey } from "@/server/ai/key-source";
import { createAiProvider } from "@/server/ai/provider";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** POST so the key stays out of URLs. Read-only: nothing is stored or audited. */
export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateAiTestRequest(json.body);
    if (!v.ok) {
      if (v.field === "provider") return apiError(422, "invalid_provider");
      if (v.field === "model") return apiError(422, "invalid_model");
      if (v.field === "api_key") return apiError(422, "invalid_api_key");
      return apiError(400, "invalid_request");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    if (v.value.apiKey !== undefined) {
      console.error(JSON.stringify({ event: "ai_key_probe", org: ctx.scope.orgId, op: "test" }));
    }
    const limit = await takeAiCall(pool, ctx.scope, "test");
    if (!limit.ok) return aiRateLimited(limit.retryAfterS);
    const key = await resolveAiKey(v.value, ctx.scope, { getDb: () => pool });
    if (!key.ok) {
      return key.code === "unavailable" ? apiError(503, "unavailable") : apiError(422, key.code);
    }
    const r = await createAiProvider(key.credential).testConnection(v.value.model, {
      signal: req.signal,
    });
    if (!r.ok) return apiError(aiFailureStatus(r.code), r.code);
    return Response.json({ ok: true }, { headers: NO_STORE });
  },
  { tier: "admin" },
);
