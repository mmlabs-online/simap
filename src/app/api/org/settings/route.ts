import { validateSeasonPut } from "@/lib/validate/season";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { getOrgSeason, setOrgSeason } from "@/server/org-settings/org-settings";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const season = await getOrgSeason(pool, ctx.scope);
    return Response.json({ season }, { headers: NO_STORE });
  },
  { tier: "user" },
);

export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateSeasonPut(json.body);
    if (!v.ok)
      return v.field === "body"
        ? apiError(400, "invalid_request")
        : apiError(422, "invalid_season");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const season = await setOrgSeason(pool, ctx.scope, ctx.sub, v.value.season);
    return Response.json({ season }, { headers: NO_STORE });
  },
  { tier: "admin" },
);
