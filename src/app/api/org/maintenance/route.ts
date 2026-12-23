import { validateMaintenancePut } from "@/lib/validate/maintenance";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { setMaintenance } from "@/server/org-settings/org-settings";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

// The member gate has already read the switch: no second query.
export const GET = withAuth(
  async (_req, ctx) => Response.json({ enabled: ctx.maintenance === true }, { headers: NO_STORE }),
  { tier: "admin" },
);

export const PUT = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateMaintenancePut(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const saved = await setMaintenance(pool, ctx.scope, ctx.sub, v.value.enabled);
    return Response.json(saved, { headers: NO_STORE });
  },
  { tier: "admin" },
);
