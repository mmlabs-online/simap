import "server-only";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { POINTS_NOT_FOUND, POINTS_OFF } from "@/server/points/history";
import type { PointsNotFound, PointsOff } from "@/server/points/history";
import { readPointsSettings } from "@/server/points/settings";
import type { EventHold, EventHoldDto } from "@/lib/points/event-hold";

/**
 * D242 event hold: an Admin sets every positive balance of the org to 0 with one `event_hold` row per member and later
 * returns exactly those amounts with `event_return` rows. The ledger rows are the backup: `ref` is the hold id on both.
 *
 * Lock order (hold and return, inside one transaction):
 *  1. the per-org advisory lock, so one hold or return runs at a time;
 *  2. hold only: every member row `for no key update`, in id order. Spends take the same lock before they read the
 *     balance, so each one is either included in the hold or sees what is left after it.
 * A hold is refused while a xì dách round of the org is open or running: opening holds the shared side of key 1 until
 * it commits, so a round opened at the same moment is either seen here or finds the emptied balance.
 * Awards and reversals do not wait: one committing after the sum stays in the balance.
 */

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type HoldResult =
  | ({ ok: true; status: 201 | 200 } & EventHoldDto)
  | PointsOff
  | { ok: false; status: 409; code: "not_allowed" | "xidach_running" };

export type ReturnResult = ({ ok: true; status: 200 } & EventHoldDto) | PointsOff | PointsNotFound;

/** The open hold (rows with no matching `event_return`), or null. Readable while cookies are off. */
export async function readEventHold(db: Db, scope: OrgScope): Promise<EventHold | null> {
  const { rows } = await orgQuery<{ id: string; held_at: Date; members: number }>(
    db,
    scope,
    `select h.ref as id, min(h.created_at) as held_at, count(*)::int as members
       from points_ledger h
      where h.org_id = $1 and h.source = 'event_hold'
        and not exists (select 1 from points_ledger r
                         where r.org_id = h.org_id and r.member_id = h.member_id
                           and r.source = 'event_return' and r.ref = h.ref)
      group by h.ref
      order by held_at
      limit 1`,
  );
  const r = rows[0];
  return r ? { id: r.id, heldAt: r.held_at.toISOString(), members: r.members } : null;
}

const HOLD_KEY_SQL = "hashtextextended('simap.points_event_hold:' || o.org_id::text, 0)";

async function lockKey(c: TxClient, scope: OrgScope, fn: string): Promise<void> {
  await orgQuery(
    c,
    scope,
    `select ${fn}(${HOLD_KEY_SQL})
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
  );
}

const lockOrg = (c: TxClient, scope: OrgScope) => lockKey(c, scope, "pg_advisory_xact_lock");

/** Shared side of the hold key: its holders run beside each other, never beside a hold or a return. */
export const lockEventHoldShared = (c: TxClient, scope: OrgScope) =>
  lockKey(c, scope, "pg_advisory_xact_lock_shared");

async function holdExists(c: TxClient, scope: OrgScope, holdId: string): Promise<boolean> {
  const { rows } = await orgQuery(
    c,
    scope,
    "select 1 from points_ledger where org_id = $1 and source = 'event_hold' and ref = $2 limit 1",
    [holdId],
  );
  return rows.length > 0;
}

/** The counts only: a total would be one member's balance in a one-member org (PTS-10). */
const audit = (
  c: TxClient,
  scope: OrgScope,
  sub: string,
  action: "points.event_hold" | "points.event_return",
  holdId: string,
  members: number,
) =>
  writeAudit(c, scope, {
    actorSub: sub,
    action,
    entity: "points_ledger",
    entityId: holdId,
    meta: { members },
  });

/** A repeat of `requestId` writes nothing (D168), also after its return. Refusals come before the first write (R7). */
export async function holdAllCookies(
  pool: TxPool,
  scope: OrgScope,
  ctx: { sub: string },
  requestId: string,
): Promise<HoldResult> {
  return withTx(pool, async (c): Promise<HoldResult> => {
    await lockOrg(c, scope);
    if (!(await readPointsSettings(c, scope)).enabled) return POINTS_OFF;
    if (await holdExists(c, scope, requestId)) {
      return { ok: true, status: 200, hold: await readEventHold(c, scope) };
    }
    if (await readEventHold(c, scope)) return { ok: false, status: 409, code: "not_allowed" };
    // A statement after the key: it sees every round whose open committed before the key was given.
    const live = await orgQuery(
      c,
      scope,
      `select 1 from xidach_rounds
       where org_id = $1 and status in ('betting', 'players', 'banker') limit 1`,
    );
    if (live.rows.length > 0) return { ok: false, status: 409, code: "xidach_running" };
    const members = await orgQuery<{ id: string }>(
      c,
      scope,
      "select id from members where org_id = $1 order by id for no key update",
    );
    // A separate statement after the lock: under READ COMMITTED it sees the spends that were in flight. No
    // `on conflict`: an unexpected clash must roll the whole hold back.
    const held = await orgQuery(
      c,
      scope,
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
       select b.org_id, b.member_id, -least(b.total, 2147483647)::int, 'event_hold', $2::text, null, $3::text
         from (select org_id, member_id, sum(amount) as total from points_ledger
                where org_id = $1 and member_id = any($4::uuid[])
                group by org_id, member_id having sum(amount) > 0) b
       returning member_id`,
      [requestId, ctx.sub, members.rows.map((m) => m.id)],
    );
    if (held.rows.length === 0) return { ok: true, status: 200, hold: null };
    await audit(c, scope, ctx.sub, "points.event_hold", requestId, held.rows.length);
    return { ok: true, status: 201, hold: await readEventHold(c, scope) };
  });
}

/** Only adds cookies, so it locks no member. A repeat writes nothing: the D168 key holds one return per member. */
export async function returnHeldCookies(
  pool: TxPool,
  scope: OrgScope,
  ctx: { sub: string },
  holdId: string,
): Promise<ReturnResult> {
  return withTx(pool, async (c): Promise<ReturnResult> => {
    await lockOrg(c, scope);
    if (!(await readPointsSettings(c, scope)).enabled) return POINTS_OFF;
    if (!(await holdExists(c, scope, holdId))) return POINTS_NOT_FOUND;
    const returned = await orgQuery(
      c,
      scope,
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
       select h.org_id, h.member_id, -h.amount, 'event_return', h.ref, null, $3::text
         from points_ledger h
        where h.org_id = $1 and h.source = 'event_hold' and h.ref = $2::text
        order by h.member_id
       on conflict (org_id, member_id, source, ref) do nothing
       returning member_id`,
      [holdId, ctx.sub],
    );
    if (returned.rows.length > 0) {
      await audit(c, scope, ctx.sub, "points.event_return", holdId, returned.rows.length);
    }
    return { ok: true, status: 200, hold: await readEventHold(c, scope) };
  });
}
