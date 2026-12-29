import { validateXidachSettingsPut } from "@/lib/validate/xidach-settings";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";
import { readXidachSettingsView, saveXidachSettings } from "@/server/xidach/settings";
import { settleXidachQuietly } from "@/server/xidach/settle";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** GAM-13: any member reads the xì dách switch and where the tables are. */
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    await settleXidachQuietly(pool, ctx.scope);
    return Response.json(await readXidachSettingsView(pool, ctx.scope, ctx.tier), {
      headers: NO_STORE,
    });
  },
  { tier: "user" },
);

/** GAM-13: an Admin turns the game on or off (audited). */
export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateXidachSettingsPut(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const saved = await saveXidachSettings(pool, ctx.scope, ctx.sub, v.enabled);
    if (!saved.ok) return apiError(409, saved.code);
    // GAM-13 *Stopping*: a save that stops the game returns the bank of a round with no bet at once.
    await settleXidachQuietly(pool, ctx.scope);
    return Response.json(await readXidachSettingsView(pool, ctx.scope, ctx.tier), {
      headers: NO_STORE,
    });
  },
  { tier: "admin" },
);
