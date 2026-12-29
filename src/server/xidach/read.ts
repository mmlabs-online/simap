import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { XIDACH_TABLE_KEY } from "@/lib/sprites/xidach";
import type { MyXidachState, RoomXidachState } from "@/lib/xidach/view";
import type { TxClient, TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { findRoomFixture } from "@/server/pet-battle/arena";
import { dbNow, ownMemberId } from "@/server/pet-battle/store";
import { readMemberBalance } from "@/server/points/balance";
import { readPointsSettings } from "@/server/points/settings";
import { findVisibleRoom } from "@/server/rooms/visibility";
import { readXidachEnabled } from "./settings";
import { readRoundView, roundGate } from "./store";
import { withXidachTx } from "./tx";

/* GAM-16 reads. No `XIDACH_AVAILABLE` check: a round that exists is shown. */

type Caller = { sub: string; access: "member" | "super_admin"; tier: Tier };

/** One snapshot, so a round and its hands always agree. */
const snapshot = <T>(pool: TxPool, fn: (c: TxClient) => Promise<T>): Promise<T> =>
  withXidachTx(pool, async (c) => {
    await c.query("set transaction isolation level repeatable read, read only");
    return fn(c);
  });

/** The table of one room and its live round, as this viewer may see it. */
export async function readRoomXidach(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  roomId: string,
): Promise<{ ok: true; value: RoomXidachState } | { ok: false; status: 404; code: "not_found" }> {
  return snapshot(pool, async (c) => {
    if (!(await findVisibleRoom(c, scope, caller.tier, roomId)))
      return { ok: false, status: 404, code: "not_found" } as const;
    const now = await dbNow(c, scope);
    const table = await findRoomFixture(c, scope, roomId, XIDACH_TABLE_KEY);
    const enabled = (await roundGate(c, scope, roomId, true)).ok;
    // Shown even when the table is gone.
    const { rows } = await orgQuery<{ id: string }>(
      c,
      scope,
      `select id from xidach_rounds
       where org_id = $1 and room_id = $2 and status in ('betting', 'players', 'banker')`,
      [roomId],
    );
    const round = rows[0]
      ? await readRoundView(c, scope, rows[0].id, await ownMemberId(c, scope, caller), now)
      : null;
    return {
      ok: true,
      value: { serverNow: now.toISOString(), hasTable: table !== null, enabled, round },
    } as const;
  });
}

/** The caller's own live round, wherever they are. A grant account gets an empty one. */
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
    if (rows[0]) state.round = await readRoundView(c, scope, rows[0].round_id, memberId, now);
    return state;
  });
}
