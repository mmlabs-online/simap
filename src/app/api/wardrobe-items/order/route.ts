import { validateWardrobeOrder } from "@/lib/validate/wardrobe";
import { WARDROBE_LIMITS } from "@/lib/wardrobe/types";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";
import { reorderWardrobeItems } from "@/server/wardrobe/edit";

export const dynamic = "force-dynamic";

export const PUT = withAuth(
  async (req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const body = await readJson(req, WARDROBE_LIMITS.orderBodyBytes);
    if (!body.ok) return apiError(400, "invalid_request");
    const v = validateWardrobeOrder(body.body);
    if (!v.ok) return apiError(v.status, v.code);
    const r = await reorderWardrobeItems(pool, ctx.scope, ctx.sub, v.value.slot, v.value.ids);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ items: r.value }, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "admin" },
);
