import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { buildRoomSignal, ROOM_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import { sendGift } from "@/server/points/gifts";
import { assertTestDb, testPool, waitForLockWait } from "@/test/db/fixtures";
import {
  accept,
  addArena,
  addFighter,
  addOpens,
  ageOpens,
  backdateOpen,
  backdateRound,
  balanceOf,
  battleOf,
  battleSettings,
  battleWorld,
  checkOut,
  counts,
  disableRoom,
  grant,
  ledgerOf,
  matchRow,
  moveTo,
  open,
  opened,
  playRound,
  running,
  setPet,
  standAt,
  type Fighter,
  type World,
} from "@/test/db/pet-battle";
import { enablePoints } from "@/test/db/lottery";
import { cancelChallenge, type ChallengeResult } from "./challenge";
import { giveUpMatch } from "./play";
import { settleBattlesDue } from "./settle";

// SIM-264: GAM-09 challenges against a real database.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const cancel = (f: Fighter, id: string) => cancelChallenge(pool, f.w.scope, f.caller, id);

/** A refusal writes nothing: ledger, match, round and fighter counts stay as they were. */
async function refused(
  w: World,
  act: () => Promise<ChallengeResult>,
  status: number,
  code: string,
  extra: Record<string, unknown> = {},
) {
  const before = await counts(w);
  expect(await act()).toEqual({ ok: false, status, code, ...extra });
  expect(await counts(w)).toEqual(before);
}

async function pair(w?: World) {
  const world = w ?? (await battleWorld(pool));
  return { w: world, a: await addFighter(world), b: await addFighter(world) };
}

const code = (r: ChallengeResult) => (r.ok ? r.status : r.code);

/** Every way a member can stop qualifying, with the answer they get for themselves. */
const DISQUALIFY: [
  string,
  number,
  string,
  (f: Fighter) => Promise<unknown>,
  Record<string, unknown>?,
][] = [
  ["checked out", 409, "not_checked_in", (f) => checkOut(f)],
  ["too far", 422, "too_far", (f) => standAt(f, 15, 15)],
  ["pet removed", 422, "no_pet", (f) => setPet(f, null)],
  [
    "balance spent",
    422,
    "not_enough_points",
    (f) =>
      pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
         values ($1, $2, -95, 'gift_sent', $3, 'system')`,
        [f.w.orgId, f.id, randomUUID()],
      ),
  ],
  [
    "cap used",
    422,
    "daily_stake_limit",
    async (f) => {
      // Two earlier matches of 20 on the same day leave 0 of a cap of 40 (the pot is refunded to the other side).
      await battleSettings(f.w, { maxStake: 20, dailyCap: 40 });
      for (let i = 0; i < 2; i++) await finishedMatch(f, 20);
    },
    { remaining: 0 },
  ],
];

/** A counted match of `f`, inserted as finished, so `f` can have it beside an open challenge. */
async function finishedMatch(f: Fighter, stake: number, startedAt = "now()"): Promise<void> {
  const x = await addFighter(f.w, { room: await addArena(f.w, `H${randomUUID().slice(0, 6)}`) });
  await pool.query(
    `insert into pet_battles (org_id, room_id, challenger_id, challenger_pet_id, stake, open_request_id, opponent_id,
       opponent_pet_id, accept_request_id, status, outcome, winner_id, opened_at, started_at, ended_at)
     values ($1, gen_random_uuid(), $2, $3, $4, $5, $6, $7, $8, 'finished', 'forfeit', $2,
       ${startedAt} - interval '1 minute', ${startedAt}, now())`,
    [f.w.orgId, f.id, f.petId, stake, randomUUID(), x.id, x.petId, randomUUID()],
  );
}

/**
 * With the match row held on a connection of its own: true when the call is answered, false as soon as it waits for a
 * lock.
 */
async function answersUnderMatchLock(id: string, call: () => Promise<unknown>) {
  const holder = new pg.Client({ connectionString: inject("simapTestDbUrl") });
  await holder.connect();
  let pending: Promise<unknown> = Promise.resolve();
  try {
    await holder.query("begin");
    await holder.query("select 1 from pet_battles where id = $1 for update", [id]);
    let done = false;
    pending = call().finally(() => (done = true));
    const deadline = Date.now() + 4000;
    while (!done && Date.now() < deadline) {
      if (await waitForLockWait(pool, 25)) return { answered: false };
    }
    return { answered: done, value: done ? await pending : undefined };
  } finally {
    await holder.query("rollback");
    await holder.end();
    await pending;
  }
}

describe("refusals (db)", () => {
  it("open: each code writes nothing", async () => {
    const { w, a, b } = await pair();
    const act =
      (f: Fighter, o: Parameters<typeof open>[1] = {}) =>
      () =>
        open(f, o);

    await refused(
      w,
      () => open({ ...a, caller: { ...a.caller, access: "super_admin" } }),
      422,
      "not_allowed",
    );
    await refused(
      w,
      () => open({ ...a, caller: { ...a.caller, sub: randomUUID() } }),
      422,
      "not_allowed",
    );
    for (const sql of [
      "update members set status = 'deactivated' where id = $1",
      "update members set left_org_at = now() where id = $1",
      "update members set removal_requested_at = now() where id = $1",
    ]) {
      const gone = await addFighter(w);
      await pool.query(sql, [gone.id]);
      await refused(w, act(gone), 422, "not_allowed");
    }
    await refused(w, act(a, { room: randomUUID() }), 409, "no_arena");
    await refused(w, act(await addFighter(w, { checkedIn: false })), 409, "not_checked_in");
    const other = await addArena(w, "B01");
    await refused(w, act(a, { room: other }), 422, "not_checked_in_here");
    const far = await addFighter(w);
    await standAt(far, 15, 15);
    await refused(w, act(far), 422, "too_far");
    await refused(w, act(await addFighter(w, { pet: false })), 422, "no_pet");
    // A pet of another org, or an item that is not a pet, is no pet.
    const foreign = await addFighter(await battleWorld(pool));
    const wrong = await addFighter(w);
    await setPet(wrong, foreign.petId);
    await refused(w, act(wrong), 422, "no_pet");
    const top = await pool.query(
      "select id from wardrobe_items where org_id = $1 and slot <> 'pet' limit 1",
      [w.orgId],
    );
    await setPet(wrong, top.rows[0].id);
    await refused(w, act(wrong), 422, "no_pet");
    await refused(w, act(a, { stake: 21 }), 422, "stake_limit", { cap: 20 });
    await refused(w, act(await addFighter(w, { balance: 9 })), 422, "not_enough_points");
    await battleSettings(w, { maxStake: 20, dailyCap: 20 });
    const capped = await addFighter(w);
    await finishedMatch(capped, 15);
    await refused(w, act(capped), 422, "daily_stake_limit", { remaining: 5 });
    await battleSettings(w);

    await opened(a);
    await refused(w, act(a), 409, "already_in_battle");
    await refused(w, act(b), 409, "arena_busy");
  });

  it("accept: 404, own challenge, expired, then the accepter's own codes", async () => {
    const { w, a, b } = await pair();
    const id = await opened(a);
    await refused(w, () => accept(b, randomUUID()), 404, "not_found");
    await refused(w, () => accept(a, id), 422, "own_challenge");
    await refused(
      w,
      () => accept({ ...b, caller: { ...b.caller, access: "super_admin" } }, id),
      422,
      "not_allowed",
    );
    for (const [, status, codeName, spoil, extra] of DISQUALIFY) {
      await battleSettings(w);
      const f = await addFighter(w);
      await spoil(f);
      await refused(w, () => accept(f, id), status, codeName, extra);
    }
    await battleSettings(w);
    // An ineligible accepter leaves the challenge open.
    expect((await matchRow(w, id)).status).toBe("open");

    const late = await addFighter(w);
    const roomB = await addArena(w, "B01");
    const c = await addFighter(w);
    await moveTo(c, roomB);
    await opened(c, { room: roomB });
    await moveTo(c, w.room);
    await refused(w, () => accept(c, id), 409, "already_in_battle");

    await backdateOpen(w, id);
    await refused(w, () => accept(late, id), 409, "challenge_gone");
  });

  it("challenger recheck: cancelled, 409 challenge_gone, nobody pays", async () => {
    const extra: typeof DISQUALIFY = [
      [
        "left the org",
        422,
        "",
        (f) => pool.query("update members set left_org_at = now() where id = $1", [f.id]),
      ],
    ];
    for (const [name, , , spoil] of [...DISQUALIFY, ...extra]) {
      const { w, a, b } = await pair();
      const id = await opened(a);
      await spoil(a);
      const before = await counts(w);
      expect(await accept(b, id), name).toEqual({
        ok: false,
        status: 409,
        code: "challenge_gone",
      });
      expect((await matchRow(w, id)).status, name).toBe("cancelled");
      expect(await counts(w), name).toEqual({ ...before, fighters: before.fighters - 1 });
      expect(await ledgerOf(w, id), name).toEqual([]);
    }
  });

  it("members.tier is never used (D127): null, user and admin accept alike", async () => {
    for (const tier of [null, "user", "admin"]) {
      const { w, a, b } = await pair();
      const id = await opened(a);
      await pool.query("update members set tier = $2 where id = $1", [a.id, tier]);
      expect(code(await accept(b, id)), String(tier)).toBe(201);
      expect((await matchRow(w, id)).status).toBe("running");
    }
    const { w, a } = await pair();
    await disableRoom(w, w.room);
    await refused(w, () => open({ ...a, caller: { ...a.caller, tier: "admin" } }), 409, "no_arena");
  });
});

describe("escrow (db)", () => {
  it("accept writes both stake rows, round 1 and both pets", async () => {
    const { w, a, b } = await pair();
    const id = await opened(a);
    // The pet is fixed when the match starts, not when it was opened.
    const second = (
      await pool.query(
        "select id from wardrobe_items where org_id = $1 and slot = 'pet' and id <> $2 limit 1",
        [w.orgId, a.petId],
      )
    ).rows[0].id;
    await setPet(a, second);
    const r = await accept(b, id);
    expect(r).toMatchObject({ ok: true, status: 201 });
    const battle = battleOf(r);
    expect(battle).toMatchObject({ you: "opponent", status: "running", stake: 10, pot: 20 });
    expect(battle.round!.no).toBe(1);
    expect(Date.parse(battle.round!.deadlineAt) - Date.parse(r.ok ? r.value.serverNow : "")).toBe(
      13_000,
    );
    expect(await ledgerOf(w, id)).toEqual([a.id, b.id].sort().map((m) => [m, "battle_stake", -10]));
    expect(await matchRow(w, id)).toMatchObject({
      status: "running",
      opponent_id: b.id,
      challenger_pet_id: second,
      opponent_pet_id: b.petId,
    });
    expect(await balanceOf(a)).toBe(90);
    expect(await balanceOf(b)).toBe(90);
    expect((await counts(w)).rounds).toBe(1);
  });

  it("a conflicting stake row rolls everything back and the challenge stays open", async () => {
    const { w, a, b } = await pair();
    const id = await opened(a);
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
       values ($1, $2, -1, 'battle_stake', $3, 'system')`,
      [w.orgId, b.id, id],
    );
    const before = await counts(w);
    await expect(accept(b, id)).rejects.toThrow("ledger insert conflict");
    expect(await counts(w)).toEqual(before);
    expect((await matchRow(w, id)).status).toBe("open");
  });
});

describe("parallel (db)", () => {
  it("two accepters on one challenge: one 201, one challenge_gone", async () => {
    for (let i = 0; i < 5; i++) {
      const { w, a, b } = await pair();
      const c = await addFighter(w);
      const id = await opened(a);
      const out = await Promise.all([accept(b, id), accept(c, id)]);
      expect(out.map(code).sort()).toEqual([201, "challenge_gone"]);
      expect(await ledgerOf(w, id)).toHaveLength(2);
      expect((await counts(w)).fighters).toBe(2);
    }
  });

  it("one member accepting on two arenas, and opening while accepting: one match", async () => {
    for (let i = 0; i < 5; i++) {
      const { w, a, b } = await pair();
      const roomB = await addArena(w, "B01");
      const c = await addFighter(w);
      await moveTo(c, roomB);
      const first = await opened(a);
      const second = await opened(c, { room: roomB });
      const both = await Promise.all([accept(b, first), accept(b, second)]);
      expect(both.map(code)).toContain(201);
      expect(both.filter((r) => r.ok)).toHaveLength(1);
      await moveTo(b, roomB);
      await refused(w, () => accept(b, second), 409, "already_in_battle");

      const x = await battleWorld(pool);
      const p = await addFighter(x);
      const q = await addFighter(x);
      const id = await opened(p);
      const roomC = await addArena(x, "C01");
      const out = await Promise.all([accept(q, id), open(q, { room: roomC })]);
      expect(out.filter((r) => r.ok)).toHaveLength(1);
      expect(
        (
          await pool.query(
            "select count(*)::int as n from pet_battle_fighters where member_id = $1",
            [q.id],
          )
        ).rows[0].n,
      ).toBe(1);
    }
  });

  it("one member accepting on two arenas in parallel: one match, one stake", async () => {
    const { w, a, b } = await pair();
    const roomB = await addArena(w, "B01");
    const c = await addFighter(w);
    await moveTo(c, roomB);
    const first = await opened(a);
    const second = await opened(c, { room: roomB });
    // A pet only `b` wears: holding its row stops b's first accept at the foreign key, past its reach check.
    const pet = (
      await pool.query(
        "select id from wardrobe_items where org_id = $1 and slot = 'pet' and id <> $2 limit 1",
        [w.orgId, b.petId],
      )
    ).rows[0].id;
    await setPet(b, pet);
    const waiting = async (n: number) => {
      for (let i = 0; i < 80; i++) {
        const { rows } = await pool.query(
          `select count(*)::int as n from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock'`,
        );
        if (rows[0].n >= n) return true;
        await new Promise((r) => setTimeout(r, 25));
      }
      return false;
    };
    const holder = await pool.connect();
    let both: Promise<ChallengeResult[]>;
    try {
      await holder.query("begin");
      await holder.query("select 1 from wardrobe_items where id = $1 for update", [pet]);
      const one = accept(b, first);
      expect(await waiting(1)).toBe(true);
      await moveTo(b, roomB);
      const two = accept(b, second);
      both = Promise.all([one, two]);
      expect(await waiting(2)).toBe(true);
    } finally {
      await holder.query("rollback");
      holder.release();
    }
    expect((await both).map(code)).toEqual([201, "already_in_battle"]);
    expect(await balanceOf(b)).toBe(90);
    expect((await matchRow(w, second)).status).toBe("open");
  });

  it("an accept against a gift of the same balance never goes below 0", async () => {
    for (let i = 0; i < 10; i++) {
      const w = await battleWorld(pool);
      const a = await addFighter(w);
      const b = await addFighter(w, { balance: 10 });
      const id = await opened(a);
      const gift = () =>
        sendGift(pool, w.scope, b.caller, {
          memberId: a.id,
          amount: 10,
          requestId: randomUUID(),
          message: null,
        });
      const [r, g] = await Promise.all([accept(b, id), gift()]);
      expect([r.ok, g.ok].filter(Boolean)).toHaveLength(1);
      expect(await balanceOf(b)).toBe(0);
    }
  });

  it("an accept waits for the spend that holds the member lock, then sees the new balance", async () => {
    const w = await battleWorld(pool);
    const a = await addFighter(w);
    const b = await addFighter(w, { balance: 10 });
    const id = await opened(a);
    const spender = await pool.connect();
    try {
      await spender.query("begin");
      await spender.query("select id from members where id = $1 for no key update", [b.id]);
      await spender.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
         values ($1, $2, -10, 'gift_sent', $3, 'system')`,
        [w.orgId, b.id, randomUUID()],
      );
      const pending = accept(b, id);
      expect(await waitForLockWait(pool, 3000)).toBe(true);
      await spender.query("commit");
      expect(code(await pending)).toBe("not_enough_points");
      expect(await balanceOf(b)).toBe(0);
    } finally {
      await spender.query("rollback");
      spender.release();
    }
  });

  it("two members open in one room: one 201, one arena_busy", async () => {
    for (let i = 0; i < 10; i++) {
      const { w, a, b } = await pair();
      const out = await Promise.all([open(a), open(b)]);
      expect(out.map(code).sort()).toEqual([201, "arena_busy"]);
      expect((await counts(w)).matches).toBe(1);
    }
  });

  it("an accept against a cancel: one wins", async () => {
    for (let i = 0; i < 10; i++) {
      const { w, a, b } = await pair();
      const id = await opened(a);
      const [acc, can] = await Promise.all([accept(b, id), cancel(a, id)]);
      const row = await matchRow(w, id);
      if (acc.ok) {
        expect(code(can)).toBe("challenge_gone");
        expect(row.status).toBe("running");
        expect(await ledgerOf(w, id)).toHaveLength(2);
      } else {
        expect([code(acc), code(can)]).toEqual(["challenge_gone", 200]);
        expect(row.status).toBe("cancelled");
        expect(await ledgerOf(w, id)).toEqual([]);
      }
    }
  });
});

describe("locks (db)", () => {
  it("accept locks the two members in ascending id order, whoever accepts", async () => {
    for (const lowerAccepts of [true, false]) {
      const { w, a, b } = await pair();
      const [low, high] = [a, b].sort((x, y) => (x.id < y.id ? -1 : 1));
      const [accepter, challenger] = lowerAccepts ? [low!, high!] : [high!, low!];
      const id = await opened(challenger);
      const holder = await pool.connect();
      const probe = await pool.connect();
      try {
        await holder.query("begin");
        await holder.query("select id from members where id = $1 for update", [low!.id]);
        const pending = accept(accepter, id);
        expect(await waitForLockWait(pool, 3000)).toBe(true);
        // Still free: accept is queued on the lower id and has not taken the higher one.
        await probe.query("begin");
        await probe.query("select id from members where id = $1 for update nowait", [high!.id]);
        await probe.query("rollback");
        await holder.query("commit");
        expect(code(await pending)).toBe(201);
      } finally {
        await probe.query("rollback");
        await holder.query("rollback");
        probe.release();
        holder.release();
      }
      expect((await matchRow(w, id)).status).toBe("running");
    }
  });

  it("deadlock: a lock in the opposite order (member sync) aborts one attempt; the retry still accepts", async () => {
    const { w, a, b } = await pair();
    const [low, high] = [a, b].sort((x, y) => (x.id < y.id ? -1 : 1));
    const id = await opened(a);
    const sync = await pool.connect();
    try {
      await sync.query("begin");
      await sync.query("select id from members where id = $1 for update", [high!.id]);
      const pending = accept(b, id);
      expect(await waitForLockWait(pool, 3000)).toBe(true);
      // Accept holds `low` and waits for `high`; this closes the cycle and accept, waiting longer, is the victim.
      await sync.query("select id from members where id = $1 for update", [low!.id]);
      await sync.query("commit");
      expect(code(await pending)).toBe(201);
    } finally {
      await sync.query("rollback");
      sync.release();
    }
    expect(await ledgerOf(w, id)).toHaveLength(2);
    expect((await counts(w)).matches).toBe(1);
  });

  it("two members accepting each other's challenge, and accept against settlement, never fail", async () => {
    for (let i = 0; i < 8; i++) {
      const { w, a, b } = await pair();
      const roomB = await addArena(w, "B01");
      const mine = await opened(a);
      await moveTo(b, roomB);
      const theirs = await opened(b, { room: roomB });
      const crossed = await Promise.all([accept(a, theirs), accept(b, mine)]);
      expect(crossed.every((r) => !r.ok)).toBe(true);
      expect((await matchRow(w, mine)).status).toBe("open");
    }
    for (let i = 0; i < 8; i++) {
      const { w, a, b } = await pair();
      const old = await running(a, b);
      await giveUpMatch(pool, w.scope, b.caller, old);
      const c = await addFighter(w);
      const prior = await running(c, b);
      await backdateRound(w, prior, 60_000);
      await ageOpens(a);
      const next = await opened(a, { room: await useRoom(w, a, b) });
      const [, r] = await Promise.all([
        settleBattlesDue(pool, w.scope, { sub: b.sub, matchId: next }),
        accept(b, next),
      ]);
      expect([201, "already_in_battle"]).toContain(code(r));
      expect((await matchRow(w, prior)).status).toBe("finished");
    }
  });
});

/** A second arena with these members standing at it. */
async function useRoom(w: World, ...fs: Fighter[]): Promise<string> {
  const room = await addArena(w, `R${randomUUID().slice(0, 6)}`);
  for (const f of fs) await moveTo(f, room);
  return room;
}

describe("daily cap (db)", () => {
  it("counts both sides, the UTC+7 day, not draw or void; the exact cap is allowed", async () => {
    const w = await battleWorld(pool);
    await battleSettings(w, { maxStake: 20, dailyCap: 30 });
    const a = await addFighter(w);
    const b = await addFighter(w);
    // b is the opponent of a 20 match: it counts for b too.
    const first = await running(a, b, { stake: 20 });
    await giveUpMatch(pool, w.scope, b.caller, first);
    await refused(w, () => open(b, { stake: 11 }), 422, "daily_stake_limit", { remaining: 10 });
    const second = await running(b, a, { stake: 10 });
    await refused(w, () => open(a), 409, "already_in_battle");
    await giveUpMatch(pool, w.scope, b.caller, second);
    await refused(w, () => open(b), 422, "daily_stake_limit", { remaining: 0 });

    // A start at today's UTC+7 midnight is today's; one millisecond before it is yesterday's.
    const midnight = `(date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh')`;
    const e = await addFighter(w);
    await finishedMatch(e, 20, midnight);
    await refused(w, () => open(e, { stake: 11 }), 422, "daily_stake_limit", { remaining: 10 });
    const f = await addFighter(w);
    await finishedMatch(f, 20, `${midnight} - interval '1 millisecond'`);
    const third = await opened(f, { stake: 20 });
    expect(code(await cancel(f, third))).toBe(200);

    // Draw and void matches do not count: play a draw and let one time out.
    const c = await addFighter(w);
    const d = await addFighter(w);
    const draw = await running(c, d, { stake: 20 });
    for (let round = 1; round <= 10; round++) await playRound(c, d, draw, round, "guard", "guard");
    await ageOpens(c);
    const voided = await running(c, d, { stake: 20 });
    await backdateRound(w, voided, 60_000);
    await settleBattlesDue(pool, w.scope);
    expect((await matchRow(w, draw)).outcome).toBe("draw");
    expect((await matchRow(w, voided)).outcome).toBe("void");
    await ageOpens(c);
    expect(code(await open(c, { stake: 20 }))).toBe(201);
  });
});

describe("switched off (db)", () => {
  const cases: [
    string,
    number,
    string,
    (w: World) => Promise<unknown>,
    Record<string, unknown>?,
  ][] = [
    ["battles off", 409, "battles_off", (w) => battleSettings(w, { enabled: false })],
    ["points off", 409, "points_off", (w) => enablePoints(pool, w.orgId, false)],
    [
      "arena removed",
      409,
      "no_arena",
      (w) => pool.query("delete from layout_fixtures where org_id = $1", [w.orgId]),
    ],
    ["room disabled", 409, "no_arena", (w) => disableRoom(w, w.room)],
    [
      "max stake lowered",
      422,
      "stake_limit",
      (w) => battleSettings(w, { maxStake: 5 }),
      { cap: 5 },
    ],
  ];

  it.each(cases)("%s: open and accept are refused", async (name, status, codeName, off, extra) => {
    const { w, a, b } = await pair();
    const id = await opened(a);
    const roomB = await addArena(w, "B01");
    const c = await addFighter(w);
    await moveTo(c, roomB);
    await off(w);
    await refused(w, () => accept(b, id), status, codeName, extra);
    // Another arena of the org; for the two room cases, the one that was switched off.
    const room = name === "arena removed" || name === "room disabled" ? w.room : roomB;
    await refused(w, () => open(c, { room }), status, codeName, extra);
    expect((await matchRow(w, id)).status).toBe("open");
  });
});

describe("replay (db)", () => {
  it("a re-sent open returns the first challenge, also in parallel, after the match and with battles off", async () => {
    const { w, a, b } = await pair();
    const requestId = randomUUID();
    const [x, y] = await Promise.all([open(a, { requestId }), open(a, { requestId })]);
    expect([code(x), code(y)].sort()).toEqual([200, 201]);
    const id = battleOf(x).id;
    expect(battleOf(y).id).toBe(id);
    expect((await counts(w)).matches).toBe(1);

    const acceptId = randomUUID();
    const [m, n] = await Promise.all([accept(b, id, acceptId), accept(b, id, acceptId)]);
    expect([code(m), code(n)].sort()).toEqual([200, 201]);
    await giveUpMatch(pool, w.scope, b.caller, id);
    await battleSettings(w, { enabled: false });

    const before = await counts(w);
    const again = await open(a, { requestId, stake: 3 });
    expect(again).toMatchObject({ ok: true, status: 200 });
    expect(battleOf(again)).toMatchObject({ id, status: "finished", stake: 10 });
    const acceptAgain = await accept(b, id, acceptId);
    expect(acceptAgain).toMatchObject({ ok: true, status: 200 });
    expect(battleOf(acceptAgain)).toMatchObject({ id, you: "opponent", status: "finished" });
    expect(await counts(w)).toEqual(before);

    // The same accept id on another match.
    await battleSettings(w);
    await ageOpens(a);
    const next = await opened(a);
    await refused(w, () => accept(b, next, acceptId), 422, "not_allowed");
  });

  it("cancel: challenger only; a re-send is 200; a running match is challenge_gone", async () => {
    const { w, a, b } = await pair();
    const id = await opened(a);
    await refused(w, () => cancel(b, id), 422, "not_allowed");
    await refused(w, () => cancel(a, randomUUID()), 404, "not_found");
    expect(battleOf(await cancel(a, id)).status).toBe("cancelled");
    expect(battleOf(await cancel(a, id)).status).toBe("cancelled");
    expect((await counts(w)).fighters).toBe(0);
    await ageOpens(a);
    const next = await running(a, b);
    await refused(w, () => cancel(a, next), 409, "challenge_gone");
  });

  it("an expired challenge frees the arena and the member for the next open", async () => {
    const { w, a, b } = await pair();
    const id = await opened(a);
    await backdateOpen(w, id);
    await refused(w, () => open(b), 409, "arena_busy");
    await settleBattlesDue(pool, w.scope);
    const row = await matchRow(w, id);
    expect(row.status).toBe("expired");
    expect(code(await open(b))).toBe(201);
    expect(battleOf(await cancel(a, id)).status).toBe("expired");
  });

  it("cancel of an overdue challenge stores it as expired", async () => {
    const { w, a } = await pair();
    const id = await opened(a);
    await backdateOpen(w, id);
    expect(battleOf(await cancel(a, id)).status).toBe("expired");
    expect((await matchRow(w, id)).status).toBe("expired");
  });

  it("the balance covers several matches only while cookies last", async () => {
    const w = await battleWorld(pool);
    const a = await addFighter(w, { balance: 10 });
    const b = await addFighter(w);
    const id = await running(a, b);
    await giveUpMatch(pool, w.scope, a.caller, id);
    await refused(w, () => open(a), 422, "not_enough_points");
    await ageOpens(a);
    await grant(w, a.id, 10);
    expect(code(await open(a))).toBe(201);
  });
});

describe("open limit (db)", () => {
  const LIMITED = { ok: false, status: 429, code: "too_many_challenges" } as const;

  /** A refused opening with a wait of `min` to `max` seconds, writing nothing. */
  async function limited(w: World, act: () => Promise<ChallengeResult>, min: number, max: number) {
    const before = await counts(w);
    const r = await act();
    expect(r).toMatchObject(LIMITED);
    expect(await counts(w)).toEqual(before);
    const wait = (r as { retryAfterS: number }).retryAfterS;
    expect(wait).toBeGreaterThanOrEqual(min);
    expect(wait).toBeLessThanOrEqual(max);
    return wait;
  }

  it("open, cancel, open again: 429; another member opens at once", async () => {
    const { w, a, b } = await pair();
    expect(code(await cancel(a, await opened(a)))).toBe(200);
    await limited(w, () => open(a), 1, 3);
    expect(code(await open(b))).toBe(201);
  });

  it("a limited opening sends no signal", async () => {
    const listener = new pg.Client({ connectionString: inject("simapTestDbUrl") });
    await listener.connect();
    const signals: string[] = [];
    let marked = () => {};
    const marker = new Promise<void>((resolve) => {
      marked = resolve;
    });
    listener.on("notification", (n) => {
      if (n.payload === "marker") marked();
      else signals.push(n.payload!);
    });
    try {
      await listener.query(`listen ${ROOM_EVENTS_CHANNEL}`);
      const { w, a } = await pair();
      await cancel(a, await opened(a));
      await limited(w, () => open(a), 1, 3);
      // Delivery keeps commit order, so everything before the marker has arrived with it.
      await pool.query("select pg_notify($1, 'marker')", [ROOM_EVENTS_CHANNEL]);
      await marker;
      const own = buildRoomSignal(w.orgId, w.room, "battle");
      expect(signals.filter((s) => s.includes(w.orgId))).toEqual([own, own]);
    } finally {
      await listener.end();
    }
  });

  it("a re-sent opening while limited answers the first challenge and does not lengthen the wait", async () => {
    const { w, a } = await pair();
    const requestId = randomUUID();
    const id = await opened(a, { requestId });
    await cancel(a, id);
    await addOpens(a, [540, 480, 420, 360, 300, 240, 180, 120, 60]);
    const wait = await limited(w, () => open(a), 50, 60);
    const before = await counts(w);
    for (let i = 0; i < 5; i++) {
      const again = await open(a, { requestId });
      expect(code(again)).toBe(200);
      expect(battleOf(again).id).toBe(id);
    }
    expect(await counts(w)).toEqual(before);
    await limited(w, () => open(a), 50, wait);
  });

  it("ten in ten minutes, per org", async () => {
    const { w, a, b } = await pair();
    await addOpens(a, [540, 480, 420], "cancelled");
    await addOpens(a, [360, 300, 240], "expired");
    await addOpens(a, [180, 120, 60, 30], "finished");
    await limited(w, () => open(a), 50, 60);

    await addOpens(b, [540, 480, 420, 360, 300, 240, 180, 120, 60]);
    expect(code(await cancel(b, await opened(b)))).toBe(200);

    // The same account in a second org.
    const other = await addFighter(await battleWorld(pool));
    await pool.query("update members set sub = $2 where id = $1", [other.id, a.sub]);
    const twin = { ...other, sub: a.sub, caller: { ...other.caller, sub: a.sub } };
    expect(code(await open(twin))).toBe(201);
  });

  it("refused openings do not count, and other refusals come first", async () => {
    const { w, a } = await pair();
    for (let i = 0; i < 12; i++) {
      await refused(w, () => open(a, { stake: 21 }), 422, "stake_limit", { cap: 20 });
    }
    await cancel(a, await opened(a));
    await limited(w, () => open(a), 1, 3);
    await refused(w, () => open(a, { stake: 21 }), 422, "stake_limit", { cap: 20 });
  });
});

describe("outsiders (db)", () => {
  const notAllowed = { ok: false, status: 422, code: "not_allowed" };

  it("a stranger's cancel does not wait for the match lock", async () => {
    const { w, a, b } = await pair();
    const spectator = await addFighter(w);
    const id = await opened(a);
    expect(await answersUnderMatchLock(id, () => cancel(spectator, id))).toEqual({
      answered: true,
      value: notAllowed,
    });
    battleOf(await accept(b, id));
    expect(await answersUnderMatchLock(id, () => cancel(b, id))).toEqual({
      answered: true,
      value: notAllowed,
    });
    expect(await cancel(spectator, randomUUID())).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
  });

  it("accepting a match that is no longer open does not wait for its lock", async () => {
    const { w, a, b } = await pair();
    const late = await addFighter(w);
    const id = await running(a, b);
    expect(await answersUnderMatchLock(id, () => accept(late, id))).toEqual({
      answered: true,
      value: { ok: false, status: 409, code: "challenge_gone" },
    });
  });

  it("the challenger's cancel waits and sees the change made while it waited", async () => {
    const { a } = await pair();
    const id = await opened(a);
    const holder = new pg.Client({ connectionString: inject("simapTestDbUrl") });
    await holder.connect();
    let pending: Promise<ChallengeResult> | undefined;
    try {
      await holder.query("begin");
      await holder.query("select 1 from pet_battles where id = $1 for update", [id]);
      pending = cancel(a, id);
      expect(await waitForLockWait(pool, 2000)).toBe(true);
      await holder.query(
        "update pet_battles set status = 'cancelled', ended_at = now() where id = $1",
        [id],
      );
      await holder.query("commit");
    } finally {
      await holder.end();
    }
    expect(battleOf(await pending!).status).toBe("cancelled");
  });
});
