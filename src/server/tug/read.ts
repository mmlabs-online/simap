import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { tugLadder } from "@/lib/tug/ladder";
import { opponentByNo, TUG_WIN_SHOW_MS, type TugMyState, type TugRoomState } from "@/lib/tug/play";
import { TUG_FEE, TUG_OPPONENTS } from "@/lib/tug/rules";
import { TUG_AVAILABLE } from "@/lib/tug/settings";
import type { TxClient, TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { dbNow, MEMBER_COLUMNS, notActive, type MemberRow } from "@/server/pet-battle/store";
import { withBattleTx } from "@/server/pet-battle/tx";
import { readMemberBalance } from "@/server/points/balance";
import { readPointsSettings } from "@/server/points/settings";
import { findVisibleRoom } from "@/server/rooms/visibility";
import { readTugEnabled } from "./settings";
import { listRoomMachines, readPaidWins } from "./store";

/* GAM-20, GAM-21 reads. No seed, play id, input, `hold`, `rewardPaid` or loss leaves here. */

type Caller = { sub: string; access: "member" | "super_admin"; tier: Tier };

/** One snapshot, so machines, players and wins agree. */
const snapshot = <T>(pool: TxPool, fn: (c: TxClient) => Promise<T>): Promise<T> =>
  withBattleTx(pool, async (c) => {
    await c.query("set transaction isolation level repeatable read, read only");
    return fn(c);
  });

async function switches(c: TxClient, scope: OrgScope, available: boolean) {
  const points = await readPointsSettings(c, scope);
  return {
    enabled: available && (await readTugEnabled(c, scope)),
    pointsOn: points.enabled,
    eventRunning: points.eventRankingOn,
  };
}

/** The machines of one room, who is playing on them and the wins of the last seconds. No route passes `available`. */
export async function readRoomTug(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  roomId: string,
  available: boolean = TUG_AVAILABLE,
): Promise<{ ok: true; value: TugRoomState } | { ok: false; status: 404; code: "not_found" }> {
  return snapshot(pool, async (c) => {
    if (!(await findVisibleRoom(c, scope, caller.tier, roomId)))
      return { ok: false, status: 404, code: "not_found" } as const;
    const now = await dbNow(c, scope);
    const state = await switches(c, scope, available);
    const machines = await listRoomMachines(c, scope, roomId);
    const { rows: playing } = await orgQuery<{
      tile_x: number;
      tile_y: number;
      member_id: string;
      name: string | null;
      opponent: number;
      match_ends_at: Date;
    }>(
      c,
      scope,
      `select p.tile_x, p.tile_y, p.member_id, m.display_name as name, p.opponent, p.match_ends_at
       from tug_plays p join members m on m.org_id = p.org_id and m.id = p.member_id
       where p.org_id = $1 and p.room_id = $2 and p.status = 'running' and p.match_ends_at > $3`,
      [roomId, now],
    );
    const { rows: wins } = await orgQuery<{
      tile_x: number;
      tile_y: number;
      member_id: string;
      name: string | null;
      opponent: number;
      ended_at: Date;
    }>(
      c,
      scope,
      `select p.tile_x, p.tile_y, p.member_id, m.display_name as name, p.opponent, p.ended_at
       from tug_plays p join members m on m.org_id = p.org_id and m.id = p.member_id
       where p.org_id = $1 and p.room_id = $2 and p.status = 'won' and p.ended_at > $3
       order by p.ended_at`,
      [roomId, new Date(now.getTime() - TUG_WIN_SHOW_MS)],
    );
    return {
      ok: true,
      value: {
        serverNow: now.toISOString(),
        ...state,
        machines: machines.map((m) => {
          const p = playing.find((r) => r.tile_x === m.tileX && r.tile_y === m.tileY);
          return {
            x: m.tileX,
            y: m.tileY,
            player: p
              ? {
                  memberId: p.member_id,
                  name: p.name ?? "",
                  opponent: opponentByNo(p.opponent)!.id,
                  until: p.match_ends_at.toISOString(),
                }
              : null,
          };
        }),
        wins: wins.map((w) => ({
          x: w.tile_x,
          y: w.tile_y,
          memberId: w.member_id,
          name: w.name ?? "",
          opponent: opponentByNo(w.opponent)!.id,
          at: w.ended_at.toISOString(),
        })),
      },
    } as const;
  });
}

/** The caller's own ladder, balance and whether a match of theirs is on. No route passes `available`. */
export async function readMyTug(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  available: boolean = TUG_AVAILABLE,
): Promise<TugMyState> {
  return snapshot(pool, async (c) => {
    const now = await dbNow(c, scope);
    const state = await switches(c, scope, available);
    let me: MemberRow | undefined;
    // A D86 account has no member row of its own to play with.
    if (caller.access !== "super_admin") {
      const { rows } = await orgQuery<MemberRow>(
        c,
        scope,
        `select ${MEMBER_COLUMNS} from members where org_id = $1 and sub = $2`,
        [caller.sub],
      );
      me = rows[0];
    }
    let busyUntil: Date | undefined;
    if (me) {
      const { rows } = await orgQuery<{ match_ends_at: Date }>(
        c,
        scope,
        `select match_ends_at from tug_plays
         where org_id = $1 and member_id = $2 and status = 'running' and match_ends_at > $3`,
        [me.id, now],
      );
      busyUntil = rows[0]?.match_ends_at;
    }
    const ladder = tugLadder(me ? await readPaidWins(c, scope, me.id, now) : [], now);
    return {
      serverNow: now.toISOString(),
      ...state,
      canPlay: me !== undefined && !notActive(me),
      balance: me && state.pointsOn ? (await readMemberBalance(c, scope, me.id)).spend : null,
      fee: TUG_FEE,
      busyUntil: busyUntil?.toISOString() ?? null,
      opponents: TUG_OPPONENTS.map(({ id, reward }) => ({ id, reward, state: ladder[id] })),
    };
  });
}
