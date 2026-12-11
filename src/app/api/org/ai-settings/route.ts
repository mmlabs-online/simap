import { validateAiSettingPut } from "@/lib/validate/ai-settings";
import { getAiSettingView, removeAiSetting, saveAiSetting } from "@/server/ai/settings";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return Response.json(await getAiSettingView(pool, ctx.scope), { headers: NO_STORE });
  },
  { tier: "admin" },
);

export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateAiSettingPut(json.body);
    if (!v.ok) {
      if (v.field === "provider") return apiError(422, "invalid_provider");
      if (v.field === "model") return apiError(422, "invalid_model");
      if (v.field === "api_key") return apiError(422, "invalid_api_key");
      return apiError(400, "invalid_request");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const saved = await saveAiSetting(pool, ctx.scope, ctx.sub, v.value);
    if (!saved.ok) return apiError(503, saved.code);
    return Response.json(saved.value, { headers: NO_STORE });
  },
  { tier: "admin" },
);

export const DELETE = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return Response.json(await removeAiSetting(pool, ctx.scope, ctx.sub), { headers: NO_STORE });
  },
  { tier: "admin" },
);
