import { validateLotterySettingsPut } from "@/lib/validate/lottery-settings";
import type { ApiErrorBody } from "@/lib/api/error";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readLotteryAdmin, saveLotterySettings } from "@/server/lottery/admin-settings";
import { logSettleFailure, settleDue } from "@/server/lottery/settle";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type Pool = NonNullable<ReturnType<typeof getPool>>;

/** GAM-02: the Gaming page settles what is due; a settle failure never fails the request (R7: nothing here is 401/403). */
async function settleQuietly(pool: Pool, scope: Parameters<typeof settleDue>[1]): Promise<void> {
  try {
    await settleDue(pool, scope);
  } catch (err) {
    logSettleFailure(err);
  }
}

/** GAM-01: Admin view of the SiLoteri settings and status. */
export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    await settleQuietly(pool, ctx.scope);
    return Response.json(await readLotteryAdmin(pool, ctx.scope), { headers: NO_STORE });
  },
  { tier: "admin" },
);

/** GAM-01: saves the five settings (audited), then settles so an enable opens a draw at once. */
export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateLotterySettingsPut(json.body);
    if (!v.ok) {
      if (v.kind === "body") return apiError(400, "invalid_request");
      const body: ApiErrorBody = { error: { code: "invalid_settings", field: v.field } };
      return Response.json(body, { status: 422, headers: NO_STORE });
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const saved = await saveLotterySettings(
      pool,
      ctx.scope,
      ctx.sub,
      v.value,
      v.value.intervalHours * 60,
    );
    if (!saved.ok) return apiError(409, saved.code);
    await settleQuietly(pool, ctx.scope);
    return Response.json(await readLotteryAdmin(pool, ctx.scope), { headers: NO_STORE });
  },
  { tier: "admin" },
);
