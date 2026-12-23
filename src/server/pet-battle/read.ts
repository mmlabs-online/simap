import "server-only";
import type { Tier } from "@/lib/auth/tier";
import {
  RESULT_LINGER_MS,
  type BattleAnswer,
  type FighterBattle,
  type MyBattleState,
  type RoomBattleState,
} from "@/lib/pet-battle/view";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readMemberBalance } from "@/server/points/balance";
import { readPointsSettings } from "@/server/points/settings";
import { findVisibleRoom } from "@/server/rooms/visibility";
import { findArena } from "./arena";
import { readPetBattleSettings } from "./settings";
import {
  dbNow,
  fighterAnswer,
  ownMemberId,
  readMatch,
  readMatchForView,
  readPet,
  sideOf,
  stakedToday,
} from "./store";

type Caller = { sub: string; access: "member" | "super_admin"; tier: Tier };
type NotFound = { ok: false; status: 404; code: "not_found" };
type ReadResult<T> = { ok: true; value: T } | NotFound;

const NOT_FOUND = { ok: false, status: 404, code: "not_found" } as const;

/** The caller's live match, or one finished a moment ago; `$n` is the earliest `ended_at` still shown. Live first. */
const liveOrRecent = (n: number) =>
  `(status in ('open', 'running') or (status = 'finished' and ended_at >= $${n}))`;
const LIVE_FIRST = "order by (status in ('open', 'running')) desc, ended_at desc limit 1";

/** One snapshot, so a match and its rounds always agree. */
const snapshot = <T>(pool: TxPool, fn: (c: TxClient) => Promise<T>): Promise<T> =>
  withTx(pool, async (c) => {
    await c.query("set transaction isolation level repeatable read, read only");
    return fn(c);
  });

/** A room's latest finished match since `$3`. */
export const ROOM_RECENT_SQL = `select id, status from pet_battles
  where org_id = $1 and room_id = $2 and status = 'finished' and ended_at >= $3
  order by ended_at desc limit 1`;

/** GAM-11: the arena of one room and its match, as this viewer may see it. */
export async function readRoomBattle(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  roomId: string,
): Promise<ReadResult<RoomBattleState>> {
  return snapshot(pool, async (c) => {
    if (!(await findVisibleRoom(c, scope, caller.tier, roomId))) return NOT_FOUND;
    const now = await dbNow(c, scope);
    const arena = await findArena(c, scope, roomId);
    const enabled =
      (await readPointsSettings(c, scope)).enabled &&
      (await readPetBattleSettings(c, scope)).enabled &&
      arena !== null &&
      !arena.roomDisabled;
    let battle = null;
    if (arena) {
      // Two reads: the live one uses the partial index; the history is searched only when nothing is live.
      let { rows } = await orgQuery<{ id: string; status: string }>(
        c,
        scope,
        `select id, status from pet_battles
         where org_id = $1 and room_id = $2 and status in ('open', 'running')`,
        [roomId],
      );
      if (rows.length === 0) {
        ({ rows } = await orgQuery<{ id: string; status: string }>(c, scope, ROOM_RECENT_SQL, [
          roomId,
          new Date(now.getTime() - RESULT_LINGER_MS),
        ]));
      }
      // An open challenge nobody can accept is hidden.
      if (rows[0] && (enabled || rows[0].status !== "open")) {
        const viewer = await ownMemberId(c, scope, caller);
        battle = await readMatchForView(c, scope, rows[0].id, viewer);
      }
    }
    return {
      ok: true,
      value: { serverNow: now.toISOString(), arena: arena !== null, enabled, battle },
    };
  });
}

/** The caller's own battle state, wherever they are. A D86 account gets an empty one. */
export async function readMyBattle(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
): Promise<MyBattleState> {
  return snapshot(pool, async (c) => {
    const now = await dbNow(c, scope);
    const pointsOn = (await readPointsSettings(c, scope)).enabled;
    const settings = await readPetBattleSettings(c, scope);
    const state: MyBattleState = {
      serverNow: now.toISOString(),
      enabled: pointsOn && settings.enabled,
      maxStake: settings.maxStake,
      dailyLeft: 0,
      balance: null,
      pet: null,
      battle: null,
    };
    const memberId = await ownMemberId(c, scope, caller);
    if (!memberId) return state;

    state.dailyLeft = Math.max(
      0,
      settings.dailyStakeCap - (await stakedToday(c, scope, memberId, now)),
    );
    if (pointsOn) state.balance = (await readMemberBalance(c, scope, memberId)).spend;
    const { rows: look } = await orgQuery<{ pixel_look_v2: unknown }>(
      c,
      scope,
      "select pixel_look_v2 from members where org_id = $1 and id = $2",
      [memberId],
    );
    state.pet = (await readPet(c, scope, look[0]?.pixel_look_v2))?.pet ?? null;
    const { rows } = await orgQuery<{ id: string }>(
      c,
      scope,
      `select id from pet_battles
       where org_id = $1 and (challenger_id = $2 or opponent_id = $2) and ${liveOrRecent(3)}
       ${LIVE_FIRST}`,
      [memberId, new Date(now.getTime() - RESULT_LINGER_MS)],
    );
    if (rows[0]) {
      state.battle = (await readMatchForView(c, scope, rows[0].id, memberId)) as FighterBattle;
    }
    return state;
  });
}

/** One match for one of its two fighters; 404 for everyone else (GAM-12: no way to look up others' matches). */
export async function readOwnMatch(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
): Promise<ReadResult<BattleAnswer>> {
  return snapshot(pool, async (c) => {
    const memberId = await ownMemberId(c, scope, caller);
    const m = memberId ? await readMatch(c, scope, id) : null;
    if (!memberId || !m || !sideOf(m, memberId)) return NOT_FOUND;
    return {
      ok: true,
      value: await fighterAnswer(c, scope, id, memberId, await dbNow(c, scope)),
    };
  });
}
