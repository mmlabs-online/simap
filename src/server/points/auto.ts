import "server-only";
import {
  autoRuleOn,
  autoRulePoints,
  isProfileComplete,
  isSkippableDbError,
  workDateStartIso,
  type AutoSource,
} from "@/lib/points/auto";
import type { PointsSettings } from "@/lib/points/settings";
import { isWorkDateSource } from "@/lib/points/sources";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { insertLedgerRow } from "./ledger";
import { readPointsSettings } from "./settings";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/**
 * Runs one auto credit inside a savepoint of the host transaction. A skippable DB error (lib `isSkippableDbError`) rolls
 * back to the savepoint, is logged without ids and returns false, so the host action still commits; anything else is
 * rethrown and the host rolls back. There is no try/catch without the savepoint.
 */
async function guarded(tx: Db, source: AutoSource, fn: () => Promise<boolean>): Promise<boolean> {
  await tx.query("savepoint points_auto", []);
  try {
    const out = await fn();
    await tx.query("release savepoint points_auto", []);
    return out;
  } catch (err) {
    if (!isSkippableDbError(err)) throw err;
    await tx.query("rollback to savepoint points_auto", []);
    await tx.query("release savepoint points_auto", []);
    const e = err as { code?: string; constraint?: string };
    console.error(
      JSON.stringify({
        event: "points_auto_failed",
        source,
        code: e.code,
        constraint: e.constraint,
      }),
    );
    return false;
  }
}

type Grant = {
  memberId: string;
  source: AutoSource;
  ref: string;
  when?: (s: PointsSettings) => boolean;
};

async function grantCore(tx: Db, scope: OrgScope, g: Grant): Promise<boolean> {
  const s = await readPointsSettings(tx, scope);
  if (!s.enabled || !autoRuleOn(s, g.source) || g.when?.(s) === false) return false;
  const { rows } = await orgQuery(
    tx,
    scope,
    `select 1 from members where org_id = $1 and id = $2 and status = 'active'
     and left_org_at is null and removal_requested_at is null`,
    [g.memberId],
  );
  if (!rows[0]) return false;
  const r = await insertLedgerRow(tx, scope, {
    memberId: g.memberId,
    amount: autoRulePoints(s, g.source),
    source: g.source,
    ref: g.ref,
    reason: null,
    actor: "system",
    reverses: null,
    createdAt: isWorkDateSource(g.source) ? workDateStartIso(g.ref) : undefined,
  });
  return r.inserted;
}

/** PTS-04: one auto credit inside the host transaction. No audit, no notification (OQ-147, NTF-01); callers ignore the result. */
export function grantAuto(tx: Db, scope: OrgScope, g: Grant): Promise<boolean> {
  return guarded(tx, g.source, () => grantCore(tx, scope, g));
}

/** PTS-04 profile complete: pays once when the member's profile meets OQ-138 (checked on every own profile save). */
export function grantProfileCompleteIfMet(
  tx: Db,
  scope: OrgScope,
  memberId: string,
): Promise<boolean> {
  return guarded(tx, "profile_complete", async () => {
    const { rows } = await orgQuery(
      tx,
      scope,
      `select profile_confirmed_at is not null as named, photo_drive_file_id is not null as photo,
              pixel_look_v2 is not null as look
       from members where org_id = $1 and id = $2`,
      [memberId],
    );
    if (!rows[0] || !isProfileComplete(rows[0])) return false;
    return grantCore(tx, scope, { memberId, source: "profile_complete", ref: "profile" });
  });
}

/** PTS-04 "on opening My Portal": the member comes only from the verified sub and the scope org (R6). */
export function checkOwnProfileComplete(pool: TxPool, scope: OrgScope, sub: string): Promise<void> {
  return withTx(pool, async (c) => {
    const { rows } = await orgQuery<{ id: string }>(
      c,
      scope,
      "select id from members where org_id = $1 and sub = $2",
      [sub],
    );
    if (!rows[0]) return;
    await grantProfileCompleteIfMet(c, scope, rows[0].id);
  });
}
