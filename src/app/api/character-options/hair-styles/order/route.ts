import { CHARACTER_OPTION_LIMITS } from "@/lib/character-options/types";
import { validateHairStyleOrder } from "@/lib/validate/character-options";
import { reorderHairStyles } from "@/server/character-options/edit";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

export const PUT = withAuth(
  async (req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readJson(req, CHARACTER_OPTION_LIMITS.orderBodyBytes);
    if (!body.ok) return apiError(400, "invalid_request");
    const v = validateHairStyleOrder(body.body);
    if (!v.ok) return apiError(v.status, v.code);
    const r = await reorderHairStyles(pool, ctx.scope, ctx.sub, v.value.ids);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ hairStyles: r.value }, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "admin" },
);
