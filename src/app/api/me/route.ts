import type { MemberAnnouncement } from "@/lib/announcements/types";
import type { EffectKey, Season } from "@/lib/season";
import { validateMePatch } from "@/lib/validate/member";
import { readCurrentAnnouncement } from "@/server/announcements/announcements";
import { getPool } from "@/server/db/pool";
import { apiError } from "@/server/http/respond";
import { withAuth, type AuthContext } from "@/server/http/with-auth";
import {
  getMember,
  getOrCreateMember,
  setOwnDisplayName,
  stampTier,
} from "@/server/members/members";
import { getOrgSettings } from "@/server/org-settings/org-settings";
import { readJson } from "@/server/request/read-json";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type Settings = { season: Season | null; effects: EffectKey[] };

type Extras = readonly [Settings, MemberAnnouncement | null | undefined];

const body = (ctx: AuthContext, member: unknown, [settings, announcement]: Extras) =>
  Response.json(
    {
      sub: ctx.sub,
      email: ctx.email,
      org: ctx.org,
      tier: ctx.tier,
      access: ctx.access,
      member,
      season: settings.season,
      effects: settings.effects,
      announcement,
      ...(ctx.maintenance && { maintenance: true as const }),
    },
    { headers: NO_STORE },
  );

/** SHL-04/06: best-effort; a failed read never fails /api/me (no season, no effects). */
async function readSettings(
  pool: Parameters<typeof getOrgSettings>[0],
  scope: AuthContext["scope"],
): Promise<Settings> {
  try {
    return await getOrgSettings(pool, scope);
  } catch {
    console.error(JSON.stringify({ event: "org_season_read_failed" }));
    return { season: null, effects: [] };
  }
}

/**
 * NTF-02: best-effort. null = none; undefined (key dropped by JSON) = the read failed, so clients keep what they had.
 * Logs no text (R3).
 */
async function readAnnouncement(
  pool: Parameters<typeof readCurrentAnnouncement>[0],
  scope: AuthContext["scope"],
  sub: string,
): Promise<MemberAnnouncement | null | undefined> {
  try {
    return await readCurrentAnnouncement(pool, scope, sub);
  } catch {
    console.error(JSON.stringify({ event: "announcement_read_failed" }));
    return undefined;
  }
}

const extras = (
  pool: Parameters<typeof getOrgSettings>[0],
  scope: AuthContext["scope"],
  sub: string,
): Promise<Extras> => Promise.all([readSettings(pool, scope), readAnnouncement(pool, scope, sub)]);

export const GET = withAuth(
  async (_req, ctx) => {
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    if (ctx.access === "super_admin") {
      const member = await getMember(pool, ctx.scope, ctx.sub);
      return body(ctx, member, await extras(pool, ctx.scope, ctx.sub));
    }
    const r = await getOrCreateMember(pool, ctx.scope, { sub: ctx.sub, email: ctx.email });
    if (!r.ok) return apiError(r.status, r.code);
    // D127: best-effort role snapshot for notification recipients; never changes the response.
    try {
      await stampTier(pool, ctx.scope, ctx.sub, ctx.tier);
    } catch {
      console.error(JSON.stringify({ event: "member_tier_stamp_failed" }));
    }
    return body(ctx, r.value, await extras(pool, ctx.scope, ctx.sub));
  },
  { tier: "user" },
);

export const PATCH = withAuth(
  async (req, ctx) => {
    const json = await readJson(req);
    if (!json.ok) return apiError(400, "invalid_request");
    const v = validateMePatch(json.body);
    if (!v.ok) return apiError(400, "invalid_request");
    const pool = getPool();
    if (!pool) return apiError(503, "unavailable");
    if (ctx.access === "super_admin" && !(await getMember(pool, ctx.scope, ctx.sub))) {
      return apiError(422, "no_linked_member");
    }
    const r = await setOwnDisplayName(
      pool,
      ctx.scope,
      { sub: ctx.sub, email: ctx.email },
      v.value.displayName,
    );
    if (!r.ok) return apiError(r.status, r.code);
    return body(ctx, r.value, await extras(pool, ctx.scope, ctx.sub));
  },
  { tier: "user" },
);
