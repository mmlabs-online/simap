import type { ApiErrorBody } from "@/lib/api/error";
import { validatePetBattleSettingsPut } from "@/lib/validate/pet-battle-settings";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readPetBattleView, savePetBattleSettings } from "@/server/pet-battle/settings";
import { settleBattlesQuietly } from "@/server/pet-battle/settle";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** GAM-08: any member reads the pet battle settings and where the arenas are. */
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    await settleBattlesQuietly(pool, ctx.scope, "skip");
    return Response.json(await readPetBattleView(pool, ctx.scope, ctx.tier), { headers: NO_STORE });
  },
  { tier: "user" },
);

/** GAM-08: an Admin saves the three settings (audited). */
export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validatePetBattleSettingsPut(json.body);
    if (!v.ok) {
      if (v.kind === "body") return apiError(400, "invalid_request");
      const body: ApiErrorBody = { error: { code: "invalid_settings", field: v.field } };
      return Response.json(body, { status: 422, headers: NO_STORE });
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    await settleBattlesQuietly(pool, ctx.scope, "wait");
    const saved = await savePetBattleSettings(pool, ctx.scope, ctx.sub, v.value);
    if (!saved.ok) return apiError(409, saved.code);
    return Response.json(await readPetBattleView(pool, ctx.scope, ctx.tier), { headers: NO_STORE });
  },
  { tier: "admin" },
);
