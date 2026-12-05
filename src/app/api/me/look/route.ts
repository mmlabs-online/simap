import { LOOK_V2_LIMITS } from "@/lib/character-look/types";
import { validatePixelLookV2 } from "@/lib/validate/pixel-look-v2";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { getOwnLook, resetOwnLook, saveOwnLook } from "@/server/members/look";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await getOwnLook(pool, ctx.scope, ctx.sub);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ look: r.value }, { headers: NO_STORE });
  },
  { tier: "user" },
);

export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req, LOOK_V2_LIMITS.bodyBytes);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validatePixelLookV2(json.body);
    if (!v.ok)
      return v.field === "body" ? apiError(400, "invalid_request") : apiError(422, "invalid_look");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await saveOwnLook(pool, ctx.scope, ctx.sub, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ look: r.value }, { headers: NO_STORE });
  },
  { tier: "user" },
);

export const DELETE = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await resetOwnLook(pool, ctx.scope, ctx.sub);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ look: null }, { headers: NO_STORE });
  },
  { tier: "user" },
);
