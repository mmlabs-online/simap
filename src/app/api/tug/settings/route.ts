import { validateXidachSettingsPut as validateSwitchPut } from "@/lib/validate/xidach-settings";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";
import { readTugSettingsView, saveTugSettings } from "@/server/tug/settings";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** GAM-18: any member reads the tug-of-war switch and where the machines are. */
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return Response.json(await readTugSettingsView(pool, ctx.scope, ctx.tier), {
      headers: NO_STORE,
    });
  },
  { tier: "user" },
);

/** GAM-18: an Admin turns the game on or off (audited). */
export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateSwitchPut(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const saved = await saveTugSettings(pool, ctx.scope, ctx.sub, v.enabled);
    if (!saved.ok) return apiError(409, saved.code);
    return Response.json(await readTugSettingsView(pool, ctx.scope, ctx.tier), {
      headers: NO_STORE,
    });
  },
  { tier: "admin" },
);
