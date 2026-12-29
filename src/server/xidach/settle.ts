import "server-only";
import { XIDACH_TABLE_KEY } from "@/lib/sprites/xidach";
import type { TxClient, TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { dbNow } from "@/server/pet-battle/store";
import { closeEmptyRound, lockRound, roundGate, type RoundRow } from "./store";
import { logXidachFailure, withXidachTx } from "./tx";

/*
 * GAM-15 *No scheduler*: a round without a bet that is overdue, or whose game has stopped (GAM-13 *Stopping*), is ended
 * by the next request that sees it, and its bank returns. Each round settles in its own transaction, so one failure does
 * not block the others and a later refusal of the request cannot undo a return. A round with a bet is left alone
 * (SIM-284). `XIDACH_AVAILABLE` plays no part here.
 */

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Pool = TxPool & Db;
/** The sweep queues on the caller's own round, the named room's or the named round; it skips every other locked one. */
export type XidachWait = { sub: string; roomId?: string; roundId?: string };
/** Every settlement transaction gives up on a lock after this, so a held row cannot drain the pool. */
const LOCK_TIMEOUT = "1s";

/**
 * Due rounds: `r` is `xidach_rounds`, `$1` the org, `$2` the table's sprite key. The status list is the predicate of
 * `xidach_rounds_org_room_live_key`, spelled out so the planner can use it. Only `exists` checks: a round whose room is
 * deleted still returns its bank.
 */
const DUE_SQL = `r.org_id = $1 and r.status in ('betting', 'players', 'banker') and r.status = 'betting'
  and r.bet_total = 0 and (
    r.deadline_at <= clock_timestamp()
    or not exists(select 1 from points_settings p
          where p.org_id = r.org_id and p.enabled and not p.event_ranking_on)
    or not exists(select 1 from xidach_settings s where s.org_id = r.org_id and s.enabled)
    or not exists(select 1 from rooms o where o.org_id = r.org_id and o.id = r.room_id and o.disabled_at is null)
    or not exists(select 1 from layout_fixtures f
          where f.org_id = r.org_id and f.room_id = r.room_id and f.sprite_key = $2))`;

/** Decides again under the round lock. */
async function settleLocked(c: TxClient, scope: OrgScope, m: RoundRow): Promise<void> {
  if (m.status !== "betting" || m.bet_total > 0) return;
  const now = await dbNow(c, scope);
  const lapsed = now.getTime() >= m.deadline_at!.getTime();
  if (!lapsed && (await roundGate(c, scope, m.room_id, true)).ok) return;
  await closeEmptyRound(c, scope, m, lapsed ? m.deadline_at! : now, "system");
}

async function settleOne(
  pool: Pool,
  scope: OrgScope,
  id: string,
  mode: "wait" | "skip",
): Promise<void> {
  try {
    await withXidachTx(pool, async (c) => {
      await c.query(`set local lock_timeout = '${LOCK_TIMEOUT}'`);
      const m = await lockRound(c, scope, id, mode);
      if (m) await settleLocked(c, scope, m);
    });
  } catch (err) {
    logXidachFailure(err, id);
  }
}

/** Ends every due round of the org. An unlocked probe first: nothing due opens no transaction. */
export async function settleXidachDue(
  pool: Pool,
  scope: OrgScope,
  wait?: XidachWait,
): Promise<void> {
  const { rows } = await orgQuery<{ id: string; blocking: boolean }>(
    pool,
    scope,
    `select r.id, coalesce(
         r.id = $3::uuid
         or r.room_id = $4::uuid
         or exists(select 1 from members m where m.org_id = r.org_id and m.sub = $5::uuid and m.id = r.banker_id),
         false) as blocking
     from xidach_rounds r where ${DUE_SQL} order by r.id`,
    [XIDACH_TABLE_KEY, wait?.roundId ?? null, wait?.roomId ?? null, wait?.sub ?? null],
  );
  for (const { id, blocking } of rows) {
    await settleOne(pool, scope, id, blocking ? "wait" : "skip");
  }
}

/** Ends the caller's own due round only, without queueing behind another request (the balance read). */
async function settleOwnXidach(pool: Pool, scope: OrgScope, sub: string): Promise<void> {
  const { rows } = await orgQuery<{ id: string }>(
    pool,
    scope,
    `select r.id from xidach_rounds r
     where ${DUE_SQL} and exists(select 1 from members m
       where m.org_id = r.org_id and m.sub = $3 and m.id = r.banker_id)`,
    [XIDACH_TABLE_KEY, sub],
  );
  if (rows[0]) await settleOne(pool, scope, rows[0].id, "skip");
}

/** `settleXidachDue` that never throws: a failed settlement never fails the request. */
export async function settleXidachQuietly(
  pool: Pool,
  scope: OrgScope,
  wait?: XidachWait,
): Promise<void> {
  try {
    await settleXidachDue(pool, scope, wait);
  } catch (err) {
    logXidachFailure(err);
  }
}

export async function settleOwnXidachQuietly(
  pool: Pool,
  scope: OrgScope,
  sub: string,
): Promise<void> {
  try {
    await settleOwnXidach(pool, scope, sub);
  } catch (err) {
    logXidachFailure(err);
  }
}
