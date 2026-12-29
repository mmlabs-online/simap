import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { XIDACH_TABLE_KEYS } from "@/lib/sprites/xidach";
import { REVEAL_MS } from "@/lib/xidach/round";
import type { MyXidachState, RoomXidachState } from "@/lib/xidach/view";
import type { TxClient, TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { checkKioskReach } from "@/server/lottery/near";
import { findRoomFixture } from "@/server/pet-battle/arena";
import { dbNow, ownMemberId } from "@/server/pet-battle/store";
import { readMemberBalance } from "@/server/points/balance";
import { readPointsSettings } from "@/server/points/settings";
import { getPositions, type Positions } from "@/server/realtime/positions";
import { findVisibleRoom } from "@/server/rooms/visibility";
import { readXidachEnabled } from "./settings";
import { readRound, readRoundView, roundGate, type RoundRow } from "./store";
import { withXidachTx } from "./tx";

/* GAM-16 reads. No `XIDACH_AVAILABLE` check: a round that exists is shown. */

type Caller = { sub: string; access: "member" | "super_admin"; tier: Tier };

/** One snapshot, so a round and its hands always agree. */
const snapshot = <T>(pool: TxPool, fn: (c: TxClient) => Promise<T>): Promise<T> =>
  withXidachTx(pool, async (c) => {
    await c.query("set transaction isolation level repeatable read, read only");
    return fn(c);
  });

const LAST_MS = 24 * 60 * 60 * 1000;

/** D260: may this viewer still bet: a member near the table who is in no round. Cheap checks first. */
async function canBet(
  c: TxClient,
  scope: OrgScope,
  caller: Caller,
  memberId: string | null,
  round: RoundRow,
  gate: Awaited<ReturnType<typeof roundGate>>,
  now: Date,
  deps: Positions,
): Promise<boolean> {
  if (round.status !== "betting" || now.getTime() >= round.deadline_at!.getTime()) return false;
  if (!memberId || memberId === round.banker_id || !gate.ok) return false;
  const { rows } = await orgQuery(
    c,
    scope,
    "select 1 from xidach_participants where org_id = $1 and member_id = $2",
    [memberId],
  );
  if (rows.length > 0) return false;
  const reach = await checkKioskReach(
    c,
    scope,
    caller.sub,
    caller.tier,
    memberId,
    gate.table,
    now,
    deps,
    true,
  );
  return reach.ok;
}

/** The table of one room and its live round or reveal, as this viewer may see it. No route passes `deps`. */
export async function readRoomXidach(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  roomId: string,
  deps: Positions = getPositions(),
): Promise<{ ok: true; value: RoomXidachState } | { ok: false; status: 404; code: "not_found" }> {
  return snapshot(pool, async (c) => {
    if (!(await findVisibleRoom(c, scope, caller.tier, roomId)))
      return { ok: false, status: 404, code: "not_found" } as const;
    const now = await dbNow(c, scope);
    const table = await findRoomFixture(c, scope, roomId, XIDACH_TABLE_KEYS);
    const gate = await roundGate(c, scope, roomId, true);
    // Shown even when the table is gone. A live round comes before a reveal.
    const { rows } = await orgQuery<{ id: string }>(
      c,
      scope,
      `select id from xidach_rounds
       where org_id = $1 and room_id = $2
         and (status in ('betting', 'players', 'banker') or (status = 'finished' and ended_at > $3))
       order by status = 'finished', ended_at desc limit 1`,
      [roomId, new Date(now.getTime() - REVEAL_MS)],
    );
    let round = null;
    if (rows[0]) {
      const memberId = await ownMemberId(c, scope, caller);
      const row = (await readRound(c, scope, rows[0].id))!;
      const may = await canBet(c, scope, caller, memberId, row, gate, now, deps);
      round = await readRoundView(c, scope, row.id, memberId, now, may);
    }
    return {
      ok: true,
      value: {
        serverNow: now.toISOString(),
        hasTable: table !== null,
        enabled: gate.ok,
        round,
      },
    } as const;
  });
}

/** The member's latest round of the last 24 h, found by their own hold: its ref is a round (banker) or a hand. */
async function latestRound(
  c: TxClient,
  scope: OrgScope,
  memberId: string,
  now: Date,
): Promise<{ id: string; status: string; ended_at: Date | null } | null> {
  const { rows: holds } = await orgQuery<{ ref: string }>(
    c,
    scope,
    `select ref from points_ledger
     where org_id = $1 and member_id = $2 and source = 'xidach_hold' and created_at > $3
     order by created_at desc limit 1`,
    [memberId, new Date(now.getTime() - LAST_MS)],
  );
  if (!holds[0]) return null;
  const { rows } = await orgQuery<{ id: string; status: string; ended_at: Date | null }>(
    c,
    scope,
    `select r.id, r.status, r.ended_at from xidach_rounds r
     where r.org_id = $1
       and ((r.id = $2::uuid and r.banker_id = $3::uuid)
         or r.id = (select h.round_id from xidach_hands h
                    where h.org_id = $1 and h.id = $2::uuid and h.member_id = $3::uuid))`,
    [holds[0].ref, memberId],
  );
  return rows[0] ?? null;
}

/** The caller's own live round or reveal, wherever they are, else their last one. A grant account gets an empty one. */
export async function readMyXidach(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
): Promise<MyXidachState> {
  return snapshot(pool, async (c) => {
    const now = await dbNow(c, scope);
    const points = await readPointsSettings(c, scope);
    const state: MyXidachState = {
      serverNow: now.toISOString(),
      enabled: points.enabled && (await readXidachEnabled(c, scope)) && !points.eventRankingOn,
      balance: null,
      round: null,
    };
    const memberId = await ownMemberId(c, scope, caller);
    if (!memberId) return state;
    if (points.enabled) state.balance = (await readMemberBalance(c, scope, memberId)).spend;
    const { rows } = await orgQuery<{ round_id: string }>(
      c,
      scope,
      "select round_id from xidach_participants where org_id = $1 and member_id = $2",
      [memberId],
    );
    if (rows[0]) {
      state.round = await readRoundView(c, scope, rows[0].round_id, memberId, now);
      return state;
    }
    const latest = await latestRound(c, scope, memberId, now);
    if (!latest) return state;
    const view = await readRoundView(c, scope, latest.id, memberId, now);
    const revealed =
      latest.status === "finished" && latest.ended_at!.getTime() + REVEAL_MS > now.getTime();
    if (revealed) state.round = view;
    else if (view) state.last = view;
    return state;
  });
}
