import { validateSeasonPut } from "@/lib/validate/season";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { getOrgSettings, setOrgSettings } from "@/server/org-settings/org-settings";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    return Response.json(await getOrgSettings(pool, ctx.scope), { headers: NO_STORE });
  },
  { tier: "user" },
);

export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateSeasonPut(json.body);
    if (!v.ok) {
      if (v.field === "body") return apiError(400, "invalid_request");
      return v.field === "effects"
        ? apiError(422, "invalid_effect")
        : apiError(422, "invalid_season");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const saved = await setOrgSettings(pool, ctx.scope, ctx.sub, v.value);
    return Response.json(saved, { headers: NO_STORE });
  },
  { tier: "admin" },
);
