import { isCanonicalUuid } from "@/lib/validate/uuid";
import { withdrawAnnouncement } from "@/server/announcements/announcements";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";

export const dynamic = "force-dynamic";

export const POST = withAuth<{ id: string }>(
  async (_req, ctx, route) => {
    const { id } = await route.params;
    if (!isCanonicalUuid(id)) return apiError(404, "not_found");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await withdrawAnnouncement(pool, ctx.scope, { sub: ctx.sub }, id);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json(
      { announcement: r.announcement },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
  { tier: "admin" },
);
