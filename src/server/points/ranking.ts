import "server-only";
import { characterOfStored } from "@/lib/character-look/resolve";
import {
  rankingMonth,
  rankRows,
  topAndOwn,
  type RankingDto,
  type RankingWhich,
} from "@/lib/points/ranking";
import { readLookOptions } from "@/server/character-options/look-options";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { NOT_EARNED_SQL } from "@/server/points/balance";
import { POINTS_OFF, type PointsOff } from "@/server/points/history";
import { readPointsSettings } from "@/server/points/settings";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Access = "member" | "super_admin";

type Row = { id: string; display_name: string; pixel_look_v2: unknown; earned: number };

/** The ranking query (exported so the EXPLAIN test runs the same text). */
export const RANKING_SQL = `with e as (
       select member_id, least(sum(amount), 2147483647)::int as earned from points_ledger
        where org_id = $1 and source not in (${NOT_EARNED_SQL}) and earn_month = $2::date
        group by member_id having sum(amount) > 0)
     select m.id, m.display_name, m.pixel_look_v2, e.earned
       from e join members m on m.org_id = $1 and m.id = e.member_id
      where m.status = 'active' and m.left_org_at is null and m.removal_requested_at is null
        and m.tier is distinct from 'admin'`;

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
 * PTS-08 / OQ-151: the top 10 members of the token's org by points earned in the UTC+7 month, and the caller's own
 * rank. Earned = every row except spends and their refunds (`purchase`, music rows); a reversal counts in the month of the row it reverses (`earn_month`,
 * OQ-149). Only active members that are not leaving are listed (as the auto-award rules), and never Admins (`members.tier`, D187). Read only; one org-scoped
 * query (R6); no member id, email or timestamp leaves this function (PTS-10).
 */
export async function readRanking(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: Access,
  which: RankingWhich,
  now: Date = new Date(),
): Promise<{ ok: true; value: RankingDto } | PointsOff> {
  if (!(await readPointsSettings(db, scope)).enabled) return POINTS_OFF;
  const month = rankingMonth(which, now);
  const { rows } = await orgQuery<Row>(db, scope, RANKING_SQL, [month]);
  const me = await rankedMemberId(db, scope, sub, access);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const { top, own } = topAndOwn(
    rankRows(rows.map((r) => ({ memberId: r.id, displayName: r.display_name, earned: r.earned }))),
    me,
  );
  const opts = top.length > 0 ? await readLookOptions(db, scope) : null;
  return {
    ok: true,
    value: {
      which,
      month: month.slice(0, 7),
      items: top.map((t) => ({
        rank: t.rank,
        displayName: t.displayName,
        character: characterOfStored(
          { v2: byId.get(t.memberId)!.pixel_look_v2, v1: null, seed: t.memberId },
          opts!,
        ),
        points: t.earned,
        isMe: t.isMe,
      })),
      own,
    },
  };
}
