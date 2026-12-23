import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { OPEN_EXPIRY_MS, OPEN_LIMIT, openWaitS, stakeRefusal } from "@/lib/pet-battle/gates";
import { firstRound } from "@/lib/pet-battle/match";
import type { BattleAnswer } from "@/lib/pet-battle/view";
import type { OpenBattleInput } from "@/lib/validate/pet-battle";
import type { TxClient, TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { checkKioskReach } from "@/server/lottery/near";
import { readMemberBalance } from "@/server/points/balance";
import { insertLedgerRow } from "@/server/points/ledger";
import { readPointsSettings } from "@/server/points/settings";
import { getPositions, type Positions } from "@/server/realtime/positions";
import { notifyRoom } from "@/server/realtime/notify";
import { findArena, type Arena } from "./arena";
import { readPetBattleSettings } from "./settings";
import {
  dbNow,
  fighterAnswer,
  lockMatch,
  MEMBER_COLUMNS,
  notActive,
  ownMemberId,
  readMatch,
  readPet,
  saveRounds,
  stakedToday,
  type MemberRow,
} from "./store";
import { battleConflict, withBattleTx } from "./tx";

/*
 * GAM-09 challenges. Locks, in this order only:
 *   open:   the own member row `for no key update`, then the insert.
 *   accept: both member rows `for no key update` in ascending id order (the lock every spend holds, so no balance can be
 *           overspent and two acceptances cannot deadlock), then the match row `for update`.
 *   cancel: the match row only.
 * Cancel, move and give up refuse an outsider on an unlocked read, then check again under the lock (SIM-274).
 * A refusal returns normally, so it commits; only an unexpected error rolls back.
 */

type Caller = { sub: string; access: "member" | "super_admin"; tier: Tier };

export type ChallengeRefusal =
  | { ok: false; status: 404; code: "not_found" }
  | {
      ok: false;
      status: 409;
      code:
        | "points_off"
        | "battles_off"
        | "no_arena"
        | "not_checked_in"
        | "already_in_battle"
        | "arena_busy"
        | "challenge_gone";
    }
  | {
      ok: false;
      status: 422;
      code:
        | "not_allowed"
        | "not_checked_in_here"
        | "too_far"
        | "no_pet"
        | "own_challenge"
        | "not_enough_points";
    }
  | { ok: false; status: 422; code: "stake_limit"; cap: number }
  | { ok: false; status: 422; code: "daily_stake_limit"; remaining: number }
  | { ok: false; status: 429; code: "too_many_challenges"; retryAfterS: number };

export type ChallengeResult =
  | { ok: true; status: 200 | 201; value: BattleAnswer }
  | ChallengeRefusal;

const NOT_ALLOWED = { ok: false, status: 422, code: "not_allowed" } as const;
const NOT_FOUND = { ok: false, status: 404, code: "not_found" } as const;
const GONE = { ok: false, status: 409, code: "challenge_gone" } as const;
const IN_BATTLE = { ok: false, status: 409, code: "already_in_battle" } as const;
const BUSY = { ok: false, status: 409, code: "arena_busy" } as const;

const answer = async (
  c: TxClient,
  scope: OrgScope,
  matchId: string,
  memberId: string,
  status: 200 | 201,
  now?: Date,
): Promise<ChallengeResult> => ({
  ok: true,
  status,
  value: await fighterAnswer(c, scope, matchId, memberId, now ?? (await dbNow(c, scope))),
});

/** Cookies and battles on, and a usable arena in the room: read inside the writing transaction. */
async function orgGate(c: TxClient, scope: OrgScope, roomId: string) {
  if (!(await readPointsSettings(c, scope)).enabled)
    return { ok: false, status: 409, code: "points_off" } as const;
  const settings = await readPetBattleSettings(c, scope);
  if (!settings.enabled) return { ok: false, status: 409, code: "battles_off" } as const;
  const arena = await findArena(c, scope, roomId);
  if (!arena || arena.roomDisabled) return { ok: false, status: 409, code: "no_arena" } as const;
  return { ok: true, settings, arena } as const;
}

/** Check-in, distance and pet. `tier` only matters for disabled rooms, which `orgGate` has already refused. */
async function presenceAndPet(
  c: TxClient,
  scope: OrgScope,
  m: MemberRow,
  tier: Tier,
  arena: Arena,
  now: Date,
  deps: Positions,
): Promise<{ ok: true; petId: string } | ChallengeRefusal> {
  const reach = await checkKioskReach(c, scope, m.sub, tier, m.id, arena, now, deps);
  if (!reach.ok) return reach;
  const pet = await readPet(c, scope, m.pixel_look_v2);
  if (!pet) return { ok: false, status: 422, code: "no_pet" };
  return { ok: true, petId: pet.id };
}

async function inBattle(c: TxClient, scope: OrgScope, memberId: string): Promise<boolean> {
  const { rows } = await orgQuery(
    c,
    scope,
    "select 1 from pet_battle_fighters where org_id = $1 and member_id = $2",
    [memberId],
  );
  return rows.length > 0;
}

async function stakeCheck(
  c: TxClient,
  scope: OrgScope,
  memberId: string,
  stake: number,
  settings: { maxStake: number; dailyStakeCap: number },
  now: Date,
): Promise<ChallengeRefusal | null> {
  const refusal = stakeRefusal({
    stake,
    maxStake: settings.maxStake,
    used: await stakedToday(c, scope, memberId, now),
    dailyCap: settings.dailyStakeCap,
    balance: (await readMemberBalance(c, scope, memberId)).spend,
  });
  return refusal ? { ok: false, status: 422, ...refusal } : null;
}

/** One member's newest openings in the limit window, whatever became of them. */
export const RECENT_OPENS_SQL = `select opened_at from pet_battles
  where org_id = $1 and challenger_id = $2 and opened_at > $3
  order by opened_at desc limit ${OPEN_LIMIT.perWindow}`;

/** GAM-09 *Opening limit*. The caller holds the own member row, so one member's openings are counted one at a time. */
async function openLimit(
  c: TxClient,
  scope: OrgScope,
  memberId: string,
  now: Date,
): Promise<ChallengeRefusal | null> {
  const { rows } = await orgQuery<{ opened_at: Date }>(c, scope, RECENT_OPENS_SQL, [
    memberId,
    new Date(now.getTime() - OPEN_LIMIT.windowMs),
  ]);
  const retryAfterS = openWaitS(
    rows.map((r) => r.opened_at),
    now,
  );
  return retryAfterS === null
    ? null
    : { ok: false, status: 429, code: "too_many_challenges", retryAfterS };
}

async function openReplay(
  c: TxClient,
  scope: OrgScope,
  memberId: string,
  requestId: string,
): Promise<ChallengeResult | null> {
  const { rows } = await orgQuery<{ id: string }>(
    c,
    scope,
    "select id from pet_battles where org_id = $1 and challenger_id = $2 and open_request_id = $3",
    [memberId, requestId],
  );
  return rows[0] ? answer(c, scope, rows[0].id, memberId, 200) : null;
}

/** GAM-09 *Open*: a challenge at the room's arena; no cookies move until it is accepted. */
export async function openChallenge(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  input: OpenBattleInput,
  deps: Positions = getPositions(),
): Promise<ChallengeResult> {
  if (caller.access === "super_admin") return NOT_ALLOWED;
  try {
    return await withBattleTx(pool, async (c): Promise<ChallengeResult> => {
      const { rows } = await orgQuery<MemberRow>(
        c,
        scope,
        `select ${MEMBER_COLUMNS} from members where org_id = $1 and sub = $2 for no key update`,
        [caller.sub],
      );
      const me = rows[0];
      if (!me || notActive(me)) return NOT_ALLOWED;
      const replay = await openReplay(c, scope, me.id, input.requestId);
      if (replay) return replay;

      const gate = await orgGate(c, scope, input.roomId);
      if (!gate.ok) return gate;
      const now = await dbNow(c, scope);
      const fit = await presenceAndPet(c, scope, me, caller.tier, gate.arena, now, deps);
      if (!fit.ok) return fit;
      if (await inBattle(c, scope, me.id)) return IN_BATTLE;
      const { rows: live } = await orgQuery(
        c,
        scope,
        "select 1 from pet_battles where org_id = $1 and room_id = $2 and status in ('open', 'running')",
        [gate.arena.roomId],
      );
      if (live.length > 0) return BUSY;
      const short = await stakeCheck(c, scope, me.id, input.stake, gate.settings, now);
      if (short) return short;
      // Last, so a member first hears of a reason they can act on.
      const limited = await openLimit(c, scope, me.id, now);
      if (limited) return limited;

      const { rows: made } = await orgQuery<{ id: string }>(
        c,
        scope,
        `insert into pet_battles (org_id, room_id, challenger_id, challenger_pet_id, stake, open_request_id, opened_at)
         select o.org_id, $2::uuid, $3::uuid, $4::uuid, $5::int, $6::uuid, $7::timestamptz
         from (select $1::uuid as org_id) o where o.org_id = $1::uuid
         returning id`,
        [gate.arena.roomId, me.id, fit.petId, input.stake, input.requestId, now],
      );
      await notifyRoom(c, scope, gate.arena.roomId, "battle");
      return answer(c, scope, made[0]!.id, me.id, 201, now);
    });
  } catch (err) {
    const conflict = battleConflict(err);
    if (conflict === "arena_busy") return BUSY;
    if (conflict === "already_in_battle") return IN_BATTLE;
    if (conflict === "replay") {
      const again = await withBattleTx(pool, async (c) => {
        const memberId = await ownMemberId(c, scope, caller);
        return memberId ? openReplay(c, scope, memberId, input.requestId) : null;
      });
      if (again) return again;
    }
    throw err;
  }
}

/** GAM-09 *Cancel*: the challenger withdraws an open challenge. A re-send answers the ended challenge. */
export async function cancelChallenge(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
): Promise<ChallengeResult> {
  return withBattleTx(pool, async (c): Promise<ChallengeResult> => {
    const memberId = await ownMemberId(c, scope, caller);
    // Unlocked: the challenger never changes (trigger), so a stranger is refused without waiting for the match.
    const peek = await readMatch(c, scope, id);
    if (!peek) return NOT_FOUND;
    if (memberId !== peek.challenger_id) return NOT_ALLOWED;
    const m = await lockMatch(c, scope, id);
    if (!m) return NOT_FOUND;
    if (m.status === "running" || m.status === "finished") return GONE;
    const now = await dbNow(c, scope);
    if (m.status === "open") {
      const expiresAt = new Date(m.opened_at.getTime() + OPEN_EXPIRY_MS);
      const expired = now >= expiresAt;
      await orgQuery(
        c,
        scope,
        "update pet_battles set status = $3, ended_at = $4 where org_id = $1 and id = $2 and status = 'open'",
        [m.id, expired ? "expired" : "cancelled", expired ? expiresAt : now],
      );
      await notifyRoom(c, scope, m.room_id, "battle");
    }
    return answer(c, scope, m.id, memberId, 200, now);
  });
}

/** GAM-09 *Accept*: rechecks both members, takes both stakes and starts round 1, in one transaction. */
export async function acceptChallenge(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
  requestId: string,
  deps: Positions = getPositions(),
): Promise<ChallengeResult> {
  if (caller.access === "super_admin") return NOT_ALLOWED;
  const run = () => withBattleTx(pool, (c) => accept(c, scope, caller, id, requestId, deps));
  try {
    return await run();
  } catch (err) {
    const conflict = battleConflict(err);
    if (conflict === "already_in_battle") return IN_BATTLE;
    // The same request won in parallel; the second run finds it.
    if (conflict === "replay") return run();
    throw err;
  }
}

async function accept(
  c: TxClient,
  scope: OrgScope,
  caller: Caller,
  id: string,
  requestId: string,
  deps: Positions,
): Promise<ChallengeResult> {
  const myId = await ownMemberId(c, scope, caller);
  if (!myId) return NOT_ALLOWED;
  // Unlocked: the challenger of a match never changes (trigger), so their row can be locked in order with the own one.
  const peek = await readMatch(c, scope, id);
  const { rows: members } = await orgQuery<MemberRow>(
    c,
    scope,
    `select ${MEMBER_COLUMNS} from members where org_id = $1 and id = any($2::uuid[])
     order by id for no key update`,
    [peek ? [myId, peek.challenger_id] : [myId]],
  );
  const me = members.find((x) => x.id === myId);
  if (!me || notActive(me)) return NOT_ALLOWED;

  const { rows: prior } = await orgQuery<{ id: string }>(
    c,
    scope,
    "select id from pet_battles where org_id = $1 and opponent_id = $2 and accept_request_id = $3",
    [me.id, requestId],
  );
  if (prior[0]) return prior[0].id === id ? answer(c, scope, id, me.id, 200) : NOT_ALLOWED;

  if (!peek) return NOT_FOUND;
  if (peek.challenger_id === me.id) return { ok: false, status: 422, code: "own_challenge" };
  // An ended or running match never opens again, so this needs no lock either.
  if (peek.status !== "open") return GONE;
  const m = await lockMatch(c, scope, id);
  if (!m) return NOT_FOUND;
  const now = await dbNow(c, scope);
  if (m.status !== "open" || now.getTime() >= m.opened_at.getTime() + OPEN_EXPIRY_MS) return GONE;

  // The accepter first, so a member who may not play cannot cancel someone's challenge.
  const gate = await orgGate(c, scope, m.room_id);
  if (!gate.ok) return gate;
  const mine = await presenceAndPet(c, scope, me, caller.tier, gate.arena, now, deps);
  if (!mine.ok) return mine;
  if (await inBattle(c, scope, me.id)) return IN_BATTLE;
  const short = await stakeCheck(c, scope, me.id, m.stake, gate.settings, now);
  if (short) return short;

  // The challenger again. The lowest tier: nobody's role stands in for another's.
  const them = members.find((x) => x.id === m.challenger_id)!;
  const theirs = notActive(them)
    ? null
    : await presenceAndPet(c, scope, them, "user", gate.arena, now, deps);
  if (!theirs?.ok || (await stakeCheck(c, scope, them.id, m.stake, gate.settings, now))) {
    await orgQuery(
      c,
      scope,
      "update pet_battles set status = 'cancelled', ended_at = $3 where org_id = $1 and id = $2 and status = 'open'",
      [m.id, now],
    );
    await notifyRoom(c, scope, m.room_id, "battle");
    return GONE;
  }

  for (const fighter of [them, me]) {
    const row = await insertLedgerRow(c, scope, {
      memberId: fighter.id,
      amount: -m.stake,
      source: "battle_stake",
      ref: m.id,
      reason: null,
      actor: fighter.sub,
    });
    if (!row.inserted) throw new Error("pet battle: ledger insert conflict");
  }
  const started = await orgQuery(
    c,
    scope,
    `update pet_battles set status = 'running', opponent_id = $3, challenger_pet_id = $4, opponent_pet_id = $5,
       accept_request_id = $6, started_at = $7
     where org_id = $1 and id = $2 and status = 'open' returning id`,
    [m.id, me.id, theirs.petId, mine.petId, requestId, now],
  );
  if (started.rows.length === 0) throw new Error("pet battle: match is not open");
  await saveRounds(c, scope, m.id, [firstRound(now.getTime())]);
  await notifyRoom(c, scope, m.room_id, "battle");
  return answer(c, scope, m.id, me.id, 201, now);
}
