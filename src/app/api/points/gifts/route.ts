import { validateGiftBody } from "@/lib/validate/points";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { sendGift } from "@/server/points/gifts";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateGiftBody(json.body);
    if (!v.ok) {
      if (v.field === "body") return apiError(400, "invalid_request");
      return v.field === "amount"
        ? apiError(422, "invalid_points")
        : apiError(422, "invalid_gift_message");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await sendGift(pool, ctx.scope, { sub: ctx.sub, access: ctx.access }, v.value);
    if (r.ok) return Response.json(r.value, { status: r.status, headers: NO_STORE });
    return apiError(r.status, r.code);
  },
  { tier: "user" },
);
