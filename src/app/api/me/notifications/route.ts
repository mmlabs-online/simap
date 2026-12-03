import { validateNotificationListQuery } from "@/lib/validate/notifications";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { listMyNotifications } from "@/server/notifications/read";

export const dynamic = "force-dynamic";

export const GET = withAuth(
  async (req, ctx) => {
    const q = validateNotificationListQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await listMyNotifications(pool, ctx.scope, ctx.sub, ctx.access, q.value);
    return Response.json(r, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
