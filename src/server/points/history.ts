import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readMemberBalance } from "@/server/points/balance";
import { readPointsSettings } from "@/server/points/settings";
import { myMemberId } from "@/server/notifications/read";
import { ISO } from "@/server/requests/requests";
import { earnMonthUtc7 } from "@/lib/points/month";
import { WORK_DATE_SOURCES } from "@/lib/points/sources";
import {
  hideGranterOnGrants,
  toHistoryItem,
  type GrantedItem,
  type PointsBalanceDto,
  type PointsHistoryItem,
  type PointsHistoryRow,
} from "@/lib/points/history";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Access = "member" | "super_admin";

export type PointsOff = { ok: false; status: 409; code: "points_off" };
export type PointsNotFound = { ok: false; status: 404; code: "not_found" };
export const POINTS_OFF: PointsOff = { ok: false, status: 409, code: "points_off" };
export const POINTS_NOT_FOUND: PointsNotFound = { ok: false, status: 404, code: "not_found" };

export type PointsPage<T> = { items: T[]; nextCursor: string | null };
export type PageQuery = { limit: number; before: string | null };

const WORK_DATE_LIST = WORK_DATE_SOURCES.map((s) => `'${s}'`).join(", ");

/** The history columns of one ledger row `l` (never `ref`; no created_at for the check-in sources, PTS-04). */
export const HISTORY_COLUMNS = `l.id, l.amount, l.source, l.reason, l.reverses,
  case when l.source in (${WORK_DATE_LIST}) then l.ref end as work_date,
  case when l.source in (${WORK_DATE_LIST}) then null else to_char(l.created_at at time zone 'UTC', ${ISO}) end as created_at,
  to_char(l.earn_month, 'YYYY-MM') as earn_month, l.actor = 'system' as by_system, a.display_name as actor_name,
  exists (select 1 from points_ledger r where r.org_id = l.org_id and r.reverses = l.id) as reversed`;

export const HISTORY_ACTOR_JOIN = `left join members a on a.org_id = l.org_id
  and a.sub = (case when l.actor = 'system' then null else l.actor end)::uuid`;

/**
 * Own history only (GAM-03: a ticket number is visible only to its member). A prize row also carries the member's own
 * jackpot share and 2-digit ticket count for that draw (D219, PTS-05), counted like `state.ts` from the caller's own
 * tickets (`p.member_id = l.member_id`), always within the row's org.
 */
const HISTORY_LOTTERY_COLUMNS = `, d.draw_no as lottery_draw_no, k.number as lottery_number,
  case when l.source = 'lottery_prize' and d.id is not null
    then (p.won::bigint * coalesce(d.prize_per_ticket, 0))::int end as lottery_jackpot_share,
  case when l.source = 'lottery_prize' and d.id is not null then p.two end as lottery_two_digit_count`;
const HISTORY_LOTTERY_JOIN = `left join lottery_tickets k on k.org_id = l.org_id and k.ledger_id = l.id
  left join lottery_draws d on d.org_id = l.org_id
    and d.id = coalesce(k.draw_id, case when l.source = 'lottery_prize' then l.ref::uuid end)
  left join lateral (
    select count(*) filter (where t.status = 'won')::int as won, count(*) filter (where t.status = 'won_2')::int as two
    from lottery_tickets t
    where l.source = 'lottery_prize' and t.org_id = l.org_id and t.draw_id = d.id and t.member_id = l.member_id
  ) p on true`;

/**
 * PTS-16: a gift row names the other member (the recipient on `gift_sent`, the giver on `gift_received`). The `uuid`
 * cast sits inside a CASE guarded by the source: other `ref` values (check-in dates) are never cast.
 */
const HISTORY_GIFT_COLUMNS = `, gm.id as gift_member_id, gm.display_name as gift_member_name`;
const HISTORY_GIFT_JOIN = `left join cookie_gifts g on g.org_id = l.org_id
    and g.id = case when l.source in ('gift_sent', 'gift_received') then l.ref::uuid end
    and l.member_id = case when l.source = 'gift_sent' then g.from_member_id else g.to_member_id end
  left join members gm on gm.org_id = l.org_id
    and gm.id = case when l.source = 'gift_sent' then g.to_member_id else g.from_member_id end`;

/**
 * GAM-12: a pet battle row names the other fighter of its match (`ref` is the match id), for members who have left the
 * org too. Both joins stay within the row's org (R6). The `uuid` cast is guarded by the source, as for gifts.
 */
const HISTORY_BATTLE_COLUMNS = `, bm.id as battle_opponent_id, bm.display_name as battle_opponent_name`;
const HISTORY_BATTLE_JOIN = `left join pet_battles pb on pb.org_id = l.org_id
    and pb.id = case when l.source in ('battle_stake', 'battle_payout', 'battle_refund') then l.ref::uuid end
    and l.member_id in (pb.challenger_id, pb.opponent_id)
  left join members bm on bm.org_id = l.org_id
    and bm.id = case when l.member_id = pb.challenger_id then pb.opponent_id else pb.challenger_id end`;

/**
 * GAM-17 *History*: a xì dách row names the other side of its round, for the banker the players in seat order, for a
 * player the banker. The banker's `ref` is the round, a player's the hand; the row's own member must be that banker or
 * that hand's member. Every joined row stays in the ledger row's org (R6). An amount is from the row member's side and
 * only of a finished round; no card, bet, seat or `ended` is read.
 */
const HISTORY_XIDACH_REF = `case when l.source in ('xidach_hold', 'xidach_return') then l.ref::uuid end`;
const HISTORY_XIDACH_COLUMNS = `, x.xidach`;
const HISTORY_XIDACH_JOIN = `left join lateral (
    select jsonb_build_object('role', 'banker', 'others', coalesce((
        select jsonb_agg(jsonb_build_object('displayName', xm.display_name,
            'amount', case when xr.status = 'finished' then -xh.amount end) order by xh.seat)
        from xidach_hands xh join members xm on xm.org_id = l.org_id and xm.id = xh.member_id
        where xh.org_id = l.org_id and xh.round_id = xr.id), '[]'::jsonb)) as xidach
    from xidach_rounds xr
    where xr.org_id = l.org_id and xr.id = ${HISTORY_XIDACH_REF} and xr.banker_id = l.member_id
    union all
    select jsonb_build_object('role', 'player', 'others', jsonb_build_array(jsonb_build_object(
        'displayName', xm.display_name, 'amount', case when xr.status = 'finished' then xh.amount end)))
    from xidach_hands xh
      join xidach_rounds xr on xr.org_id = l.org_id and xr.id = xh.round_id
      join members xm on xm.org_id = l.org_id and xm.id = xr.banker_id
    where xh.org_id = l.org_id and xh.id = ${HISTORY_XIDACH_REF} and xh.member_id = l.member_id
  ) x on true`;

/**
 * GAM-22 *History*: a tug-of-war row names the machine's opponent (`ref` is the play id), and only for the play's own
 * member. The `uuid` cast is guarded by the source, as for gifts. No seed, input or result is read.
 */
const HISTORY_TUG_COLUMNS = `, tp.opponent as tug_opponent`;
const HISTORY_TUG_JOIN = `left join tug_plays tp on tp.org_id = l.org_id
    and tp.id = case when l.source in ('tug_play', 'tug_reward') then l.ref::uuid end
    and tp.member_id = l.member_id`;

/** PTS-05 / OQ-143: every points read stops with 409 while points are off. */
async function isOff(db: Db, scope: OrgScope): Promise<boolean> {
  return !(await readPointsSettings(db, scope)).enabled;
}

/** One ledger row as a history item (the body of a grant or reversal response); null when not in the scope org. */
export async function readHistoryEntry(
  db: Db,
  scope: OrgScope,
  ledgerId: string,
): Promise<PointsHistoryItem | null> {
  const { rows } = await orgQuery<PointsHistoryRow>(
    db,
    scope,
    `select ${HISTORY_COLUMNS} from points_ledger l ${HISTORY_ACTOR_JOIN} where l.org_id = $1 and l.id = $2`,
    [ledgerId],
  );
  return rows[0] ? toHistoryItem(rows[0]) : null;
}

function page<R extends { id: string }, T>(
  rows: R[],
  limit: number,
  map: (r: R) => T,
): PointsPage<T> {
  const more = rows.length > limit;
  const kept = more ? rows.slice(0, limit) : rows;
  return { items: kept.map(map), nextCursor: more ? kept[kept.length - 1].id : null };
}

async function memberPage(
  db: Db,
  scope: OrgScope,
  memberId: string,
  q: PageQuery,
  own = false,
): Promise<PointsPage<PointsHistoryItem>> {
  const { rows } = await orgQuery<PointsHistoryRow>(
    db,
    scope,
    `select ${HISTORY_COLUMNS}${HISTORY_GIFT_COLUMNS}${HISTORY_BATTLE_COLUMNS}${HISTORY_XIDACH_COLUMNS}${HISTORY_TUG_COLUMNS}${own ? HISTORY_LOTTERY_COLUMNS : ""}
     from points_ledger l ${HISTORY_ACTOR_JOIN} ${HISTORY_GIFT_JOIN} ${HISTORY_BATTLE_JOIN}
       ${HISTORY_XIDACH_JOIN} ${HISTORY_TUG_JOIN} ${own ? HISTORY_LOTTERY_JOIN : ""}
     where l.org_id = $1 and l.member_id = $2
       and ($3::uuid is null or (l.created_at, l.id) < (select c.created_at, c.id from points_ledger c
            where c.org_id = $1 and c.member_id = $2 and c.id = $3::uuid))
     order by l.created_at desc, l.id desc limit $4`,
    [memberId, q.before, q.limit + 1],
  );
  return page(rows, q.limit, toHistoryItem);
}

const dto = async (
  db: Db,
  scope: OrgScope,
  memberId: string,
  now: Date,
): Promise<PointsBalanceDto> => ({
  month: earnMonthUtc7(now).slice(0, 7),
  ...(await readMemberBalance(db, scope, memberId, now)),
});

/** PTS-05: the caller's own balance. A caller with no member row (D86 super-admin) has zeros. */
export async function readOwnBalance(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: Access,
  now: Date = new Date(),
): Promise<{ ok: true; value: PointsBalanceDto } | PointsOff> {
  if (await isOff(db, scope)) return POINTS_OFF;
  const me = await myMemberId(db, scope, sub, access);
  if (me === null) {
    return {
      ok: true,
      value: {
        month: earnMonthUtc7(now).slice(0, 7),
        spend: 0,
        earnedThisMonth: 0,
        earnedAllTime: 0,
      },
    };
  }
  return { ok: true, value: await dto(db, scope, me, now) };
}

/** PTS-05: the caller's own history, newest first. */
export async function listOwnHistory(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: Access,
  q: PageQuery,
): Promise<{ ok: true; value: PointsPage<PointsHistoryItem> } | PointsOff> {
  if (await isOff(db, scope)) return POINTS_OFF;
  const me = await myMemberId(db, scope, sub, access);
  if (me === null) return { ok: true, value: { items: [], nextCursor: null } };
  const own = await memberPage(db, scope, me, q, true);
  return { ok: true, value: { ...own, items: own.items.map(hideGranterOnGrants) } };
}

async function loadMember(db: Db, scope: OrgScope, memberId: string) {
  const { rows } = await orgQuery<{
    id: string;
    display_name: string | null;
    status: string;
    left_org_at: unknown;
    removal_requested_at: unknown;
    earners_hidden: boolean;
  }>(
    db,
    scope,
    "select id, display_name, status, left_org_at, removal_requested_at, earners_hidden from members where org_id = $1 and id = $2",
    [memberId],
  );
  return rows[0] ?? null;
}

/** PTS-05 / OQ-144: an Admin reads any member's balance in the org, including a deactivated member. */
export async function readMemberPoints(
  db: Db,
  scope: OrgScope,
  memberId: string,
  now: Date = new Date(),
): Promise<
  | {
      ok: true;
      value: {
        member: { id: string; displayName: string | null; active: boolean };
        /** Left out of Top Hoa Hậu by an Admin (D253); returned to Admins only. */
        earnersHidden: boolean;
      } & PointsBalanceDto;
    }
  | PointsOff
  | PointsNotFound
> {
  if (await isOff(db, scope)) return POINTS_OFF;
  const m = await loadMember(db, scope, memberId);
  if (!m) return POINTS_NOT_FOUND;
  return {
    ok: true,
    value: {
      member: {
        id: m.id,
        displayName: m.display_name,
        active: m.status === "active" && m.left_org_at === null && m.removal_requested_at === null,
      },
      earnersHidden: m.earners_hidden,
      ...(await dto(db, scope, m.id, now)),
    },
  };
}

/** PTS-05 / OQ-144: an Admin reads any member's history in the org. */
export async function listMemberHistory(
  db: Db,
  scope: OrgScope,
  memberId: string,
  q: PageQuery,
): Promise<{ ok: true; value: PointsPage<PointsHistoryItem> } | PointsOff | PointsNotFound> {
  if (await isOff(db, scope)) return POINTS_OFF;
  if (!(await loadMember(db, scope, memberId))) return POINTS_NOT_FOUND;
  return { ok: true, value: await memberPage(db, scope, memberId, q) };
}

type GrantedRow = PointsHistoryRow & { member_id: string; member_name: string | null };

/** OQ-144: the grants and mission approvals the caller made, newest first; `memberId` narrows to one member of the org. */
export async function listGrantedBy(
  db: Db,
  scope: OrgScope,
  sub: string,
  q: PageQuery & { memberId: string | null },
): Promise<{ ok: true; value: PointsPage<GrantedItem> } | PointsOff | PointsNotFound> {
  if (await isOff(db, scope)) return POINTS_OFF;
  if (q.memberId !== null && !(await loadMember(db, scope, q.memberId))) return POINTS_NOT_FOUND;
  const { rows } = await orgQuery<GrantedRow>(
    db,
    scope,
    `select ${HISTORY_COLUMNS}, l.member_id, m.display_name as member_name
     from points_ledger l ${HISTORY_ACTOR_JOIN}
     join members m on m.org_id = l.org_id and m.id = l.member_id
     where l.org_id = $1 and l.actor = $2 and l.source in ('grant', 'mission')
       and ($3::uuid is null or l.member_id = $3::uuid)
       and ($4::uuid is null or (l.created_at, l.id) < (select c.created_at, c.id from points_ledger c
            where c.org_id = $1 and c.actor = $2 and c.source in ('grant', 'mission') and c.id = $4::uuid))
     order by l.created_at desc, l.id desc limit $5`,
    [sub, q.memberId, q.before, q.limit + 1],
  );
  return {
    ok: true,
    value: page(rows, q.limit, (r) => ({
      ...toHistoryItem(r),
      member: { id: r.member_id, displayName: r.member_name },
    })),
  };
}
