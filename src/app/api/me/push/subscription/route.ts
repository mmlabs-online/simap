import { validatePushSubscription, validatePushUnsubscribe } from "@/lib/validate/push";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { getPushConfig } from "@/server/push/config";
import { subscribeOwn, unsubscribeOwn } from "@/server/push/subscriptions";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const PUT = withAuth(
  async (req, ctx) => {
    if (getPushConfig().mode === "off") return apiError(409, "push_disabled");
    const json = await readJson(req, 4096);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validatePushSubscription(json.body);
    if (!v.ok) {
      if (v.field === "body") return apiError(400, "invalid_request");
      return v.field === "host"
        ? apiError(422, "push_service_not_allowed")
        : apiError(422, "invalid_subscription");
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await subscribeOwn(pool, ctx.scope, ctx.sub, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ ok: true }, { headers: NO_STORE });
  },
  { tier: "user" },
);

export const DELETE = withAuth(
  async (req, ctx) => {
    const json = await readJson(req, 4096);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validatePushUnsubscribe(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await unsubscribeOwn(pool, ctx.scope, ctx.sub, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ ok: true }, { headers: NO_STORE });
  },
  { tier: "user" },
);
