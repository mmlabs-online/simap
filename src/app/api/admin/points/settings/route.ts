import { withLegacyBudgetKey } from "@/lib/points/settings";
import { validatePointsSettingsPut } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readPointsSettingsAdmin, savePointsSettings } from "@/server/points/settings-write";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const view = await readPointsSettingsAdmin(pool, ctx.scope);
    return Response.json(
      { ...view, settings: withLegacyBudgetKey(view.settings) },
      { headers: NO_STORE },
    );
  },
  { tier: "admin" },
);

export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validatePointsSettingsPut(json.body);
    if (!v.ok) {
      return v.field === "body"
        ? apiError(400, "invalid_request")
        : apiError(422, "invalid_points");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const saved = await savePointsSettings(pool, ctx.scope, ctx.sub, v.value);
    return Response.json(
      { ...saved, settings: withLegacyBudgetKey(saved.settings) },
      { headers: NO_STORE },
    );
  },
  { tier: "admin" },
);
