import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { markAllMyNotificationsRead } from "@/server/notifications/read";

export const dynamic = "force-dynamic";

export const POST = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const updated = await markAllMyNotificationsRead(pool, ctx.scope, ctx.sub, ctx.access);
    return Response.json({ updated }, { headers: { "Cache-Control": "no-store" } });
  },
  { tier: "user" },
);
