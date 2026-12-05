import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/**
 * NTF-01 / D126: ids of the org's active Manager+ members, from the `members.tier` snapshot. Recipient choice only,
 * never authorization (D127, R6). Read-only and lock-free, meant for the writing transaction's client; the actor is
 * dropped later by `writeNotifications`.
 */
export async function managerRecipientIds(c: Db, scope: OrgScope): Promise<string[]> {
  const { rows } = await orgQuery<{ id: string }>(
    c,
    scope,
    `select id from members
     where org_id = $1 and tier in ('manager', 'admin') and status = 'active'
       and left_org_at is null and removal_requested_at is null
     order by id`,
  );
  return rows.map((r) => r.id);
}
