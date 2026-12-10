import {
  parseAnnouncementHistoryQuery,
  validateAnnouncementPublish,
} from "@/lib/validate/announcement";
import { listAnnouncementHistory, publishAnnouncement } from "@/server/announcements/announcements";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth } from "@/server/http/with-auth";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export const POST = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateAnnouncementPublish(json.body);
    if (!v.ok) {
      return v.code === "invalid_request" ? apiError(400, v.code) : apiError(422, v.code);
    }
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const r = await publishAnnouncement(pool, ctx.scope, { sub: ctx.sub }, v.value);
    if (!r.ok) return apiError(r.status, r.code);
    return Response.json({ announcement: r.announcement }, { status: r.status, headers: NO_STORE });
  },
  { tier: "admin" },
);

export const GET = withAuth(
  async (req, ctx) => {
    const q = parseAnnouncementHistoryQuery(new URL(req.url).searchParams);
    if (!q.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    const page = await listAnnouncementHistory(pool, ctx.scope, q.value);
    return Response.json(page, { headers: NO_STORE });
  },
  { tier: "admin" },
);
