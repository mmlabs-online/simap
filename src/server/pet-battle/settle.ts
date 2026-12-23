import "server-only";
import { OPEN_EXPIRY_MS } from "@/lib/pet-battle/gates";
import { advance } from "@/lib/pet-battle/match";
import type { TxClient, TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { notifyRoom } from "@/server/realtime/notify";
import { dbNow, finishMatch, lockMatch, readRounds, saveRounds, type MatchRow } from "./store";
import { logBattleFailure, withBattleTx } from "./tx";

/*
 * GAM-10 *No scheduler*: an overdue match is resolved by the next request that sees it. All state is in the database, so
 * a restart loses nothing. Each match settles in its own transaction, so one failure does not block the others and a
 * later refusal of the request cannot undo a payout.
 */

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Pool = TxPool & Db;
/** "wait" (writes) queues on a locked match; "skip" (reads) leaves it to whoever holds it. */
export type SettleMode = "wait" | "skip";

const EXPIRY_SQL = `interval '${OPEN_EXPIRY_MS} milliseconds'`;

/** Live matches with something overdue; `b` is `pet_battles`, `$1` the org. */
const DUE_SQL = `b.org_id = $1 and (
  (b.status = 'open' and b.opened_at <= clock_timestamp() - ${EXPIRY_SQL})
  or (b.status = 'running' and exists(select 1 from pet_battle_rounds r
        where r.org_id = b.org_id and r.match_id = b.id and r.resolved_at is null
          and r.deadline_at <= clock_timestamp())))`;

/** Expires an open challenge, or resolves the overdue rounds of a running match. The caller holds the match lock. */
async function settleLocked(c: TxClient, scope: OrgScope, m: MatchRow): Promise<void> {
  const now = await dbNow(c, scope);
  if (m.status === "open") {
    const expiresAt = new Date(m.opened_at.getTime() + OPEN_EXPIRY_MS);
    if (now < expiresAt) return;
    await orgQuery(
      c,
      scope,
      "update pet_battles set status = 'expired', ended_at = $3 where org_id = $1 and id = $2 and status = 'open'",
      [m.id, expiresAt],
    );
  } else if (m.status === "running") {
    const state = advance(m.started_at!.getTime(), await readRounds(c, scope, m.id), now.getTime());
    if (state.changed.length === 0 && !state.result) return;
    await saveRounds(c, scope, m.id, state.changed);
    if (state.result) await finishMatch(c, scope, m, state.result);
  } else {
    return;
  }
  await notifyRoom(c, scope, m.room_id, "battle");
}

async function settleOne(
  pool: Pool,
  scope: OrgScope,
  id: string,
  mode: SettleMode,
  lockTimeout?: string,
): Promise<void> {
  await withBattleTx(pool, async (c) => {
    if (lockTimeout) await c.query(`set local lock_timeout = '${lockTimeout}'`);
    const m = await lockMatch(c, scope, id, mode);
    if (m) await settleLocked(c, scope, m);
  });
}

/** Settles every due match of the org. An unlocked probe first: nothing due opens no transaction. */
export async function settleBattlesDue(
  pool: Pool,
  scope: OrgScope,
  mode: SettleMode,
): Promise<void> {
  const { rows } = await orgQuery<{ id: string }>(
    pool,
    scope,
    `select b.id from pet_battles b where ${DUE_SQL} order by b.id`,
  );
  for (const { id } of rows) {
    try {
      await settleOne(pool, scope, id, mode);
    } catch (err) {
      logBattleFailure(err);
    }
  }
}

/** Settles the caller's own due match only, without queueing behind another request (the balance read, AC 5). */
export async function settleOwnBattle(pool: Pool, scope: OrgScope, sub: string): Promise<void> {
  const { rows } = await orgQuery<{ id: string }>(
    pool,
    scope,
    `select b.id from pet_battles b
     where ${DUE_SQL} and b.id in (
       select f.match_id from pet_battle_fighters f
         join members m on m.org_id = f.org_id and m.id = f.member_id
       where f.org_id = $1 and m.sub = $2)`,
    [sub],
  );
  if (rows[0]) await settleOne(pool, scope, rows[0].id, "skip", "1s");
}

/** `settleBattlesDue` that never throws: a failed settlement never fails the request. */
export async function settleBattlesQuietly(
  pool: Pool,
  scope: OrgScope,
  mode: SettleMode,
): Promise<void> {
  try {
    await settleBattlesDue(pool, scope, mode);
  } catch (err) {
    logBattleFailure(err);
  }
}

export async function settleOwnBattleQuietly(
  pool: Pool,
  scope: OrgScope,
  sub: string,
): Promise<void> {
  try {
    await settleOwnBattle(pool, scope, sub);
  } catch (err) {
    logBattleFailure(err);
  }
}
