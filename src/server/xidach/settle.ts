import "server-only";
import { XIDACH_TABLE_KEY } from "@/lib/sprites/xidach";
import type { TxClient, TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { dbNow } from "@/server/pet-battle/store";
import { resolveTable } from "./play";
import { closeEmptyRound, lockRound, roundGate, type RoundRow } from "./store";
import { logXidachFailure, withXidachTx } from "./tx";

/*
 * GAM-15 *No scheduler*: an overdue round is moved on by the next request that sees it: a round without a bet ends and
 * its bank returns (also when the game has stopped, GAM-13 *Stopping*), a round with a bet is dealt, played out and
 * paid. Each round settles in its own transaction, so one failure does not block the others and a later refusal of the
 * request cannot undo it. `XIDACH_AVAILABLE` plays no part here.
 */

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Pool = TxPool & Db;
/**
 * The sweep queues on the caller's own round (banker or player), the named room's or the named round; it skips every
 * other locked one. `"all"` queues on every due round (the event hold).
 */
export type XidachWait = "all" | { sub: string; roomId?: string; roundId?: string };
/** Every settlement transaction gives up on a lock after this, so a held row cannot drain the pool. */
const LOCK_TIMEOUT = "1s";

/**
 * Due rounds: `r` is `xidach_rounds`, `$1` the org, `$2` the table's sprite key. The status list is the predicate of
 * `xidach_rounds_org_room_live_key`, spelled out so the planner can use it. Only `exists` checks: a round whose room is
 * deleted still returns its bank. A stopped game changes nothing for a round with a bet.
 */
const DUE_SQL = `r.org_id = $1 and r.status in ('betting', 'players', 'banker') and (
    r.deadline_at <= clock_timestamp()
    or (r.status = 'betting' and r.bet_total = 0 and (
      not exists(select 1 from points_settings p
            where p.org_id = r.org_id and p.enabled and not p.event_ranking_on)
      or not exists(select 1 from xidach_settings s where s.org_id = r.org_id and s.enabled)
      or not exists(select 1 from rooms o where o.org_id = r.org_id and o.id = r.room_id and o.disabled_at is null)
      or not exists(select 1 from layout_fixtures f
            where f.org_id = r.org_id and f.room_id = r.room_id and f.sprite_key = $2))))`;

/** Is the member with this sub (`$n`) in the round, as banker or player? */
const takesPart = (n: string) => `exists(select 1 from xidach_participants x
    join members m on m.org_id = x.org_id and m.id = x.member_id
    where x.org_id = r.org_id and x.round_id = r.id and m.sub = ${n})`;

/** Decides again under the round lock. */
async function settleLocked(c: TxClient, scope: OrgScope, m: RoundRow): Promise<void> {
  if (m.status === "finished" || m.status === "cancelled") return;
  const now = await dbNow(c, scope);
  const lapsed = now.getTime() >= m.deadline_at!.getTime();
  if (m.status === "betting" && m.bet_total === 0) {
    if (!lapsed && (await roundGate(c, scope, m.room_id, true)).ok) return;
    await closeEmptyRound(c, scope, m, lapsed ? m.deadline_at! : now, "system");
  } else if (lapsed) {
    await resolveTable(c, scope, m, now);
  }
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
  const own = wait === "all" ? undefined : wait;
  const { rows } = await orgQuery<{ id: string; blocking: boolean }>(
    pool,
    scope,
    `select r.id, coalesce(
         $6::boolean
         or r.id = $3::uuid
         or r.room_id = $4::uuid
         or ${takesPart("$5::uuid")},
         false) as blocking
     from xidach_rounds r where ${DUE_SQL} order by r.id`,
    [XIDACH_TABLE_KEY, own?.roundId ?? null, own?.roomId ?? null, own?.sub ?? null, wait === "all"],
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
    `select r.id from xidach_rounds r where ${DUE_SQL} and ${takesPart("$3::uuid")}`,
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
