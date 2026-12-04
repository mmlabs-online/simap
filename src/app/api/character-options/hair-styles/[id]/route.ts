import { CHARACTER_OPTION_LIMITS } from "@/lib/character-options/types";
import { validateHairStylePatch } from "@/lib/validate/character-options";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { updateHairStyle } from "@/server/character-options/edit";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

export const PATCH = withAuth<{ id: string }>(
  async (req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readJson(req, CHARACTER_OPTION_LIMITS.bodyBytes);
    if (!body.ok) return apiError(400, "invalid_request");
    const v = validateHairStylePatch(body.body);
    if (!v.ok) return apiError(v.status, v.code);
    const r = await updateHairStyle(pool, ctx.scope, ctx.sub, id, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "admin" },
);
