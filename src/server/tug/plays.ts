import "server-only";
import { randomInt } from "node:crypto";
import type { Tier } from "@/lib/auth/tier";
import { tugLadder } from "@/lib/tug/ladder";
import { tugReplay } from "@/lib/tug/match";
import {
  opponentByNo,
  playTimes,
  sentTooEarly,
  type TugResultAnswer,
  type TugStartAnswer,
} from "@/lib/tug/play";
import { TUG_FEE, TUG_OPPONENTS, TUG_RULES_VERSION } from "@/lib/tug/rules";
import { TUG_AVAILABLE } from "@/lib/tug/settings";
import type { PlayResultInput, StartPlayInput } from "@/lib/validate/tug";
import type { TxClient, TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { checkKioskReach, type ReachResult } from "@/server/lottery/near";
import { dbNow, MEMBER_COLUMNS, notActive, type MemberRow } from "@/server/pet-battle/store";
import { withBattleTx } from "@/server/pet-battle/tx";
import { readMemberBalance } from "@/server/points/balance";
import { insertLedgerRow } from "@/server/points/ledger";
import { notifyRoom } from "@/server/realtime/notify";
import { getPositions, type Positions } from "@/server/realtime/positions";
import { findVisibleRoom } from "@/server/rooms/visibility";
import {
  listRoomMachines,
  PLAY_COLUMNS,
  readOwnPlay,
  readPaidWins,
  readPlayByRequest,
  readTugGate,
  startAnswer,
  type PlayRow,
  type TugGateRefusal,
} from "./store";

/*
 * GAM-20: starting a play and settling it. Locks, in this order only:
 *   start:  the own member row `for no key update`, then the machine key (an advisory lock on org, room and tile), then
 *           the own overdue play.
 *   result: the own member row `for no key update`, then the own play.
 * The holder of a machine key already has its member row and waits for no other member, so there is no cycle with
 * gifts, the event hold, xì dách or the member sync. The member lock is the one every spend holds, so no balance can be
 * overspent. Whether the machine is busy is read in a statement after the one that takes its key: only a later
 * statement sees what the previous holder committed.
 * A refusal returns before the first write, so it commits nothing; only an unexpected error rolls back.
 */

type Caller = { sub: string; access: "member" | "super_admin"; tier: Tier };

export type TugRefusal =
  | { ok: false; status: 404; code: "not_found" }
  | TugGateRefusal
  | Exclude<ReachResult, { ok: true }>
  | {
      ok: false;
      status: 409;
      code: "tug_rules_changed" | "no_machine" | "already_playing" | "machine_busy" | "play_closed";
    }
  | {
      ok: false;
      status: 422;
      code: "not_allowed" | "opponent_locked" | "not_enough_points" | "invalid_timeline";
    }
  | { ok: false; status: 503; code: "unavailable" };

export type StartResult = { ok: true; status: 200 | 201; value: TugStartAnswer } | TugRefusal;
export type SendResult = { ok: true; status: 200; value: TugResultAnswer } | TugRefusal;

const NOT_ALLOWED = { ok: false, status: 422, code: "not_allowed" } as const;
const NOT_FOUND = { ok: false, status: 404, code: "not_found" } as const;
const NO_MACHINE = { ok: false, status: 409, code: "no_machine" } as const;
const CLOSED = { ok: false, status: 409, code: "play_closed" } as const;
const INVALID = { ok: false, status: 422, code: "invalid_timeline" } as const;

/** Unique keys the member lock should make unreachable; if one fires, the whole transaction runs once more. */
const RERUN_KEYS: readonly unknown[] = [
  "tug_plays_request_key",
  "tug_plays_org_member_live_key",
  "tug_plays_org_member_week_paid_key",
];

async function withTugTx<T>(pool: TxPool, fn: (c: TxClient) => Promise<T>): Promise<T> {
  try {
    return await withBattleTx(pool, fn);
  } catch (err) {
    const e = err as { code?: unknown; constraint?: unknown } | null;
    if (e?.code !== "23505" || !RERUN_KEYS.includes(e.constraint)) throw err;
    return withBattleTx(pool, fn);
  }
}

/** The caller's member row, locked as every spend locks it. */
async function lockOwnMember(c: TxClient, scope: OrgScope, sub: string): Promise<MemberRow | null> {
  const { rows } = await orgQuery<MemberRow>(
    c,
    scope,
    `select ${MEMBER_COLUMNS} from members where org_id = $1 and sub = $2 for no key update`,
    [sub],
  );
  return rows[0] ?? null;
}

/** One player per machine (D258): the key text of the SIM-290 migration header. */
async function lockMachine(
  c: TxClient,
  scope: OrgScope,
  roomId: string,
  x: number,
  y: number,
): Promise<void> {
  await orgQuery(
    c,
    scope,
    `select pg_advisory_xact_lock(hashtextextended('simap.tug_machine:' || o.org_id::text || ':' || $2::uuid::text
       || ':' || $3::int::text || ':' || $4::int::text, 0))
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    [roomId, x, y],
  );
}

/** Takes the fee and stores the play in one transaction. No route passes `deps` or `available`. */
export async function startPlay(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  input: StartPlayInput,
  deps: Positions = getPositions(),
  available: boolean = TUG_AVAILABLE,
): Promise<StartResult> {
  if (caller.access === "super_admin") return NOT_ALLOWED;
  return withTugTx(pool, (c) => start(c, scope, caller, input, deps, available));
}

async function start(
  c: TxClient,
  scope: OrgScope,
  caller: Caller,
  input: StartPlayInput,
  deps: Positions,
  available: boolean,
): Promise<StartResult> {
  const me = await lockOwnMember(c, scope, caller.sub);
  if (!me || notActive(me)) return NOT_ALLOWED;
  // A re-send returns the first play, whatever the rest of the body says.
  const prior = await readPlayByRequest(c, scope, me.id, input.requestId);
  if (prior) return { ok: true, status: 200, value: startAnswer(prior, await dbNow(c, scope)) };

  if (!(await findVisibleRoom(c, scope, caller.tier, input.roomId))) return NOT_FOUND;
  const gate = await readTugGate(c, scope, available);
  if (!gate.ok) return gate;
  if (input.rulesVersion !== TUG_RULES_VERSION)
    return { ok: false, status: 409, code: "tug_rules_changed" };
  const machine = (await listRoomMachines(c, scope, input.roomId)).find(
    (m) => m.tileX === input.x && m.tileY === input.y,
  );
  if (!machine || machine.roomDisabled) return NO_MACHINE;
  const reach = await checkKioskReach(
    c,
    scope,
    me.sub,
    caller.tier,
    me.id,
    machine,
    await dbNow(c, scope),
    deps,
  );
  if (!reach.ok) return reach;

  await lockMachine(c, scope, machine.roomId, machine.tileX, machine.tileY);
  // Read after both locks: the week, the ladder and the stored times agree.
  const now = await dbNow(c, scope);
  const { rows: live } = await orgQuery(
    c,
    scope,
    `select 1 from tug_plays
     where org_id = $1 and member_id = $2 and status = 'running' and match_ends_at > $3`,
    [me.id, now],
  );
  if (live.length > 0) return { ok: false, status: 409, code: "already_playing" };
  const opponent = TUG_OPPONENTS.find((o) => o.id === input.opponent)!;
  if (tugLadder(await readPaidWins(c, scope, me.id, now), now)[opponent.id] === "locked")
    return { ok: false, status: 422, code: "opponent_locked" };
  if ((await readMemberBalance(c, scope, me.id)).spend < TUG_FEE)
    return { ok: false, status: 422, code: "not_enough_points" };
  const { rows: busy } = await orgQuery(
    c,
    scope,
    `select 1 from tug_plays
     where org_id = $1 and room_id = $2 and tile_x = $3 and tile_y = $4 and status = 'running' and match_ends_at > $5
     limit 1`,
    [machine.roomId, machine.tileX, machine.tileY, now],
  );
  if (busy.length > 0) return { ok: false, status: 409, code: "machine_busy" };

  // The first write. The old play is past its match time, or `live` had found it.
  await orgQuery(
    c,
    scope,
    `update tug_plays set status = 'unfinished', ended_at = $3
     where org_id = $1 and member_id = $2 and status = 'running' and match_ends_at <= $3`,
    [me.id, now],
  );
  const { matchEndsAt, resultUntil } = playTimes(now);
  const { rows: made } = await orgQuery<PlayRow>(
    c,
    scope,
    `insert into tug_plays (org_id, room_id, tile_x, tile_y, member_id, opponent, week, fee, reward, rules_version,
       seed, request_id, started_at, match_ends_at, result_until)
     select o.org_id, $2::uuid, $3::int, $4::int, $5::uuid, $6::smallint,
       date_trunc('week', $7::timestamptz at time zone 'Asia/Ho_Chi_Minh')::date, $8::int, $9::int, $10::smallint,
       $11::bigint, $12::uuid, $7::timestamptz, $13::timestamptz, $14::timestamptz
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid
     returning ${PLAY_COLUMNS}`,
    [
      machine.roomId,
      machine.tileX,
      machine.tileY,
      me.id,
      opponent.no,
      now,
      TUG_FEE,
      opponent.reward,
      TUG_RULES_VERSION,
      randomInt(2 ** 32),
      input.requestId,
      matchEndsAt,
      resultUntil,
    ],
  );
  const play = made[0]!;
  const taken = await insertLedgerRow(c, scope, {
    memberId: me.id,
    amount: -play.fee,
    source: "tug_play",
    ref: play.id,
    reason: null,
    actor: me.sub,
  });
  if (!taken.inserted) throw new Error("tug: ledger insert conflict");
  await notifyRoom(c, scope, machine.roomId, "tug");
  return { ok: true, status: 201, value: startAnswer(play, now) };
}

/**
 * Replays the input, decides and pays the first win of the week. No check of the switch, `TUG_AVAILABLE`, cookies, the
 * event ranking, the check-in or the distance: a running play finishes (GAM-18 *Stopping*).
 */
export async function sendResult(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
  input: PlayResultInput,
): Promise<SendResult> {
  if (caller.access === "super_admin") return NOT_ALLOWED;
  return withTugTx(pool, (c) => settle(c, scope, caller, id, input));
}

async function settle(
  c: TxClient,
  scope: OrgScope,
  caller: Caller,
  id: string,
  { hold, input }: PlayResultInput,
): Promise<SendResult> {
  const me = await lockOwnMember(c, scope, caller.sub);
  if (!me) return NOT_FOUND;
  const play = await readOwnPlay(c, scope, me.id, id);
  if (!play) return NOT_FOUND;
  const opponent = opponentByNo(play.opponent)!;
  const answer = (status: "won" | "lost", rewardPaid: boolean): SendResult => ({
    ok: true,
    status: 200,
    value: {
      play: { id: play.id, opponent: opponent.id, status, reward: play.reward, rewardPaid },
    },
  });
  // A re-send gets the first answer; its body is ignored.
  if (play.status === "won" || play.status === "lost") return answer(play.status, play.reward_paid);
  if (play.status === "unfinished") return CLOSED;
  const now = await dbNow(c, scope);
  if (now.getTime() > play.result_until.getTime()) return CLOSED;

  const replay = tugReplay({
    version: play.rules_version,
    opponent: opponent.id,
    seed: Number(play.seed),
    mode: hold ? "hold" : "tap",
    input,
  });
  if (!replay.ok) {
    // Unknown rules: only after a rollback. Not the player's fault, so the browser keeps trying.
    return replay.error === "unknown_rules"
      ? { ok: false, status: 503, code: "unavailable" }
      : INVALID;
  }
  if (sentTooEarly(play.started_at, replay.endTick, now)) return INVALID;

  const status = replay.winner === "member" ? "won" : "lost";
  // `week` is the play's own, so a win counts for the week it started in. The member lock came in an earlier statement,
  // so the subquery sees every paid win.
  const { rows: ended } = await orgQuery<{ reward: number; reward_paid: boolean; room_id: string }>(
    c,
    scope,
    `update tug_plays p set status = $3::text, ended_at = $4, hold = $5, input = $6::smallint[],
       reward_paid = ($3::text = 'won' and not exists (
         select 1 from tug_plays q where q.org_id = p.org_id and q.member_id = p.member_id and q.week = p.week
           and q.opponent = p.opponent and q.reward_paid))
     where p.org_id = $1 and p.id = $2 and p.status = 'running'
     returning p.reward, p.reward_paid, p.room_id`,
    [play.id, status, now, hold, input],
  );
  const row = ended[0];
  if (!row) throw new Error("tug: play is not running");
  if (row.reward_paid) {
    const paid = await insertLedgerRow(c, scope, {
      memberId: me.id,
      amount: row.reward,
      source: "tug_reward",
      ref: play.id,
      reason: null,
      actor: "system",
    });
    if (!paid.inserted) throw new Error("tug: ledger insert conflict");
  }
  await notifyRoom(c, scope, row.room_id, "tug");
  return answer(status, row.reward_paid);
}
