import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { earnMonthUtc7 } from "@/lib/points/month";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type MemberBalance = { spend: number; earnedThisMonth: number; earnedAllTime: number };

/**
 * A member's balances inside the scope's org (PTS-01): spend balance over all rows, earned over all rows except
 * `purchase`. A reversal counts in the month of the row it reverses (`earn_month`, OQ-149).
 * `memberId` is the verified member's id, never a body value (R6).
 */
export async function readMemberBalance(
  db: Db,
  scope: OrgScope,
  memberId: string,
  now: Date = new Date(),
): Promise<MemberBalance> {
  const r = await orgQuery(
    db,
    scope,
    `select coalesce(sum(amount), 0)::int as spend,
            coalesce(sum(amount) filter (where source <> 'purchase'), 0)::int as earned_all_time,
            coalesce(sum(amount) filter (where source <> 'purchase' and earn_month = $3::date), 0)::int as earned_month
     from points_ledger where org_id = $1 and member_id = $2`,
    [memberId, earnMonthUtc7(now)],
  );
  const row = r.rows[0];
  return {
    spend: row.spend,
    earnedThisMonth: row.earned_month,
    earnedAllTime: row.earned_all_time,
  };
}
