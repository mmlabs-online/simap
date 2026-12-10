import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import type { PointsSource } from "@/lib/points/sources";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type LedgerRow = {
  id: string;
  member_id: string;
  amount: number;
  source: PointsSource;
  ref: string;
  reason: string | null;
  actor: string;
  reverses: string | null;
  earn_month: string;
};

export type NewLedgerRow = {
  memberId: string;
  amount: number;
  source: PointsSource;
  ref: string;
  reason: string | null;
  /** `system` or the verified sub of the actor; never a request value. */
  actor: string;
  reverses?: string | null;
  /** ISO instant for `created_at`; only the PTS-04 check-in rules (first and early) set it (the start of the work date). Default: the DB clock. */
  createdAt?: string;
};

const COLUMNS = `id, member_id, amount, source, ref, reason, actor, reverses, to_char(earn_month, 'YYYY-MM-DD') as earn_month`;

/**
 * The one ledger writer. `created_at` is the DB clock unless a PTS-04 check-in rule passes the start of the work date
 * (SIM-147); `earn_month` is set by the trigger. The caller supplies the member id from verified data.
 *
 * `on conflict do nothing` has no target, so it also swallows `points_ledger_org_reverses_key`: after `inserted: false`
 * a caller must look the key up with `findLedgerRowByKey` and never treat 0 rows as a replay.
 */
export async function insertLedgerRow(
  db: Db,
  scope: OrgScope,
  r: NewLedgerRow,
): Promise<{ inserted: true; row: LedgerRow } | { inserted: false }> {
  const { rows } = await orgQuery<LedgerRow>(
    db,
    scope,
    `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses, created_at)
     select o.org_id, $2::uuid, $3::int, $4::text, $5::text, $6::text, $7::text, $8::uuid, coalesce($9::timestamptz, now())
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid
     on conflict do nothing
     returning ${COLUMNS}`,
    [
      r.memberId,
      r.amount,
      r.source,
      r.ref,
      r.reason,
      r.actor,
      r.reverses ?? null,
      r.createdAt ?? null,
    ],
  );
  return rows[0] ? { inserted: true, row: rows[0] } : { inserted: false };
}

/** The row stored under a D168 key `(member, source, ref)` in the scope org, or null. */
export async function findLedgerRowByKey(
  db: Db,
  scope: OrgScope,
  memberId: string,
  source: PointsSource,
  ref: string,
): Promise<LedgerRow | null> {
  const { rows } = await orgQuery<LedgerRow>(
    db,
    scope,
    `select ${COLUMNS} from points_ledger where org_id = $1 and member_id = $2 and source = $3 and ref = $4`,
    [memberId, source, ref],
  );
  return rows[0] ?? null;
}
