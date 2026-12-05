import { CHARACTER_OPTION_LIMITS } from "@/lib/character-options/types";
import { validateColourCreate } from "@/lib/validate/character-options";
import { createColour } from "@/server/character-options/edit";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

export const POST = withAuth(
  async (req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readJson(req, CHARACTER_OPTION_LIMITS.bodyBytes);
    if (!body.ok) return apiError(400, "invalid_request");
    const v = validateColourCreate(body.body);
    if (!v.ok) return apiError(v.status, v.code);
    const r = await createColour(pool, ctx.scope, ctx.sub, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(r.value, { status: 201, headers: { "Cache-Control": "no-store" } });
  },
  { tier: "admin" },
);
