import "server-only";
import { characterOfStored } from "@/lib/character-look/resolve";
import {
  EVENT_EARNERS_SOURCES,
  EVENT_RANKING_START,
  rankRows,
  topAndOwn,
  type AnyRankingBoard,
  type RankingDto,
} from "@/lib/points/ranking";
import { earnMonthUtc7 } from "@/lib/points/month";
import { weekEarnMonthsUtc7, weekWindowUtc7 } from "@/lib/points/week";
import { readLookOptions } from "@/server/character-options/look-options";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { clampInt, SPEND_SQL } from "@/server/points/balance";
import { POINTS_OFF, type PointsOff } from "@/server/points/history";
import { readPointsSettings } from "@/server/points/settings";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Access = "member" | "super_admin";

type Row = {
  id: string;
  display_name: string;
  pixel_look_v2: unknown;
  has_photo: boolean;
  photo_version: number;
  points: number;
};

const MEMBER_FILTER = `join members m on m.org_id = $1 and m.id = x.member_id
      where m.status = 'active' and m.left_org_at is null and m.removal_requested_at is null
        and m.tier is distinct from 'admin'`;
/** Top Hoa Hậu only (weekly and event): members an Admin left out of it (D253). */
const EARNERS_FILTER = `${MEMBER_FILTER}
        and not m.earners_hidden`;
const SELECT = `select m.id, m.display_name, m.pixel_look_v2,
       (m.photo_drive_file_id is not null) as has_photo, m.photo_version, x.points from x`;

/**
 * Richest, also on the event page (D252): the current balance, the same expression as `readMemberBalance().spend`.
 * Exported for the EXPLAIN test.
 */
export const RICHEST_SQL = `with x as (
       select member_id, ${clampInt("sum(amount)")} as points from points_ledger
        where org_id = $1 group by member_id having sum(amount) > 0)
     ${SELECT} ${MEMBER_FILTER}`;

/**
 * Top earners: cookies given by other members (`kudos` and `gift_received` rows, always from another member:
 * kudos_not_self_check, cookie_gifts_not_self_check, PTS-16) in the week, plus reversals of those rows; a reversal counts at the time of the row it reverses. `earn_month` is the
 * reversed row's, so the two-month pre-filter is exact. Params: from, to, first and last month of the week.
 */
export const EARNERS_SQL = `with x as (
       select l.member_id, least(sum(l.amount), 2147483647)::int as points from points_ledger l
        left join points_ledger o on o.org_id = $1 and o.id = l.reverses
        where l.org_id = $1 and (l.source in ('kudos', 'gift_received')
               or (l.source = 'reversal' and o.source in ('kudos', 'gift_received')))
          and l.earn_month in ($4::date, $5::date)
          and coalesce(o.created_at, l.created_at) >= $2::timestamptz
          and coalesce(o.created_at, l.created_at) < $3::timestamptz
        group by l.member_id having sum(l.amount) > 0)
     ${SELECT} ${EARNERS_FILTER}`;

/** Top spenders: spends minus `music_refund` in the week (`lottery_prize` and `tug_reward` are not subtracted). Params: from, to. */
export const SPENDERS_SQL = `with x as (
       select member_id, ${clampInt("-sum(amount)")} as points from points_ledger
        where org_id = $1 and source in (${SPEND_SQL}, 'music_refund')
          and created_at >= $2::timestamptz and created_at < $3::timestamptz
        group by member_id having -sum(amount) > 0)
     ${SELECT} ${MEMBER_FILTER}`;

/**
 * Event Top Hoa Hậu (D241): its sources since the event start, plus reversals of those rows, a reversal counting at
 * the time of the row it reverses (`earn_month` is that row's). Built from constants only. Params: start, its month.
 */
const EVENT_EARNERS_LIST = EVENT_EARNERS_SOURCES.map((s) => `'${s}'`).join(", ");
export const EVENT_EARNERS_SQL = `with x as (
       select l.member_id, least(sum(l.amount), 2147483647)::int as points from points_ledger l
        left join points_ledger o on o.org_id = $1 and o.id = l.reverses
        where l.org_id = $1 and (l.source in (${EVENT_EARNERS_LIST})
               or (l.source = 'reversal' and o.source in (${EVENT_EARNERS_LIST})))
          and l.earn_month >= $3::date
          and coalesce(o.created_at, l.created_at) >= $2::timestamptz
        group by l.member_id having sum(l.amount) > 0)
     ${SELECT} ${EARNERS_FILTER}`;

/**
 * The caller's member id for the own-rank row; null for the super-admin grant and for an Admin (`members.tier`), who
 * is not ranked (D187). The tier snapshot only hides the row; it authorizes nothing (R6, D127).
 */
async function rankedMemberId(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: Access,
): Promise<string | null> {
  if (access === "super_admin") return null;
  const { rows } = await orgQuery<{ id: string; tier: string | null }>(
    db,
    scope,
    "select id, tier from members where org_id = $1 and sub = $2",
    [sub],
  );
  const r = rows[0];
  return r && r.tier !== "admin" ? r.id : null;
}

/**
 * PTS-08 / D226: the top 10 members of the token's org on one board (richest by balance, top earners or top spenders
 * of the UTC+7 Mon-Sun week), and the caller's own rank. Only active members that are not leaving are listed, and never
 * Admins (`members.tier`, D187). Read only; org-scoped queries (R6); no email or timestamp leaves this function
 * (PTS-10). Each listed item carries its member id and photo state so the view can show the profile photo (D227).
 * The two event boards (D241) answer 409 `not_allowed` while the org's switch is off.
 */
export async function readRanking(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: Access,
  board: AnyRankingBoard,
  now: Date = new Date(),
): Promise<
  { ok: true; value: RankingDto } | PointsOff | { ok: false; status: 409; code: "not_allowed" }
> {
  const settings = await readPointsSettings(db, scope);
  if (!settings.enabled) return POINTS_OFF;
  const event = board === "eventRichest" || board === "eventEarners";
  if (event && !settings.eventRankingOn) return { ok: false, status: 409, code: "not_allowed" };
  const w = weekWindowUtc7(now);
  const months = weekEarnMonthsUtc7(now);
  const start = new Date(EVENT_RANKING_START);
  const eventParams = [EVENT_RANKING_START, earnMonthUtc7(start)];
  const queries: Record<AnyRankingBoard, [string, unknown[]]> = {
    richest: [RICHEST_SQL, []],
    earners: [EARNERS_SQL, [w.from, w.to, months[0], months[months.length - 1]]],
    spenders: [SPENDERS_SQL, [w.from, w.to]],
    eventRichest: [RICHEST_SQL, []],
    eventEarners: [EVENT_EARNERS_SQL, eventParams],
  };
  const [sql, params] = queries[board];
  const { rows } = await orgQuery<Row>(db, scope, sql, params);
  const me = await rankedMemberId(db, scope, sub, access);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const { top, own } = topAndOwn(
    rankRows(rows.map((r) => ({ memberId: r.id, displayName: r.display_name, points: r.points }))),
    me,
  );
  const opts = top.length > 0 ? await readLookOptions(db, scope) : null;
  return {
    ok: true,
    value: {
      board,
      weekStart: board === "richest" || event ? null : w.weekStart,
      items: top.map((t) => ({
        rank: t.rank,
        memberId: t.memberId,
        displayName: t.displayName,
        hasPhoto: byId.get(t.memberId)!.has_photo,
        photoVersion: byId.get(t.memberId)!.photo_version,
        character: characterOfStored(
          { v2: byId.get(t.memberId)!.pixel_look_v2, v1: null, seed: t.memberId },
          opts!,
        ),
        points: t.points,
        isMe: t.isMe,
      })),
      own,
    },
  };
}
