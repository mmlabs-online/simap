import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { buildRoomSignal, ROOM_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import { holdAllCookies } from "@/server/points/event-hold";
import { sendGift } from "@/server/points/gifts";
import { assertTestDb, testPool } from "@/test/db/fixtures";
import { enablePoints } from "@/test/db/lottery";
import {
  balanceOf,
  checkOut,
  disableRoom,
  moveTo,
  standAt,
  type Fighter,
  type World,
} from "@/test/db/pet-battle";
import {
  addMachineRoom,
  addPlayer,
  awayFromMonday,
  code,
  holdMachine,
  holdMember,
  losing,
  moneyOk,
  placeMachine,
  playOf,
  playRow,
  seedPaidWin,
  seedPlay,
  send,
  start,
  startInput,
  tugCounts,
  tugLedger,
  tugSwitch,
  tugWorld,
  waiting,
  winning,
  withHolder,
} from "@/test/db/tug";
import { startPlay, type StartResult } from "./plays";
import { readMyTug } from "./read";

// SIM-293: GAM-20 start and result against a real database.

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
  await awayFromMonday(pool);
});
afterAll(async () => {
  await pool.end();
});

async function world(balance = 100) {
  const w = await tugWorld(pool);
  return { w, f: await addPlayer(w, { balance }) };
}

/** A refusal writes nothing. */
async function refused(w: World, act: () => Promise<Parameters<typeof code>[0]>, expected: object) {
  const before = await tugCounts(w);
  expect(await act()).toMatchObject({ ok: false, ...expected });
  expect(await tugCounts(w)).toEqual(before);
}

const pointsOff = (w: World) => enablePoints(pool, w.orgId, false);
const eventOn = (w: World) =>
  pool.query("update points_settings set event_ranking_on = true where org_id = $1", [w.orgId]);
const removeMachines = (w: World) =>
  pool.query("delete from layout_fixtures where org_id = $1", [w.orgId]);
const setMember = (f: Fighter, set: string) =>
  pool.query(`update members set ${set} where id = $1`, [f.id]);

/** Takes `amount` cookies away, as a spend would. */
const spend = (f: Fighter, amount: number) =>
  pool.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
     values ($1, $2, $3, 'gift_sent', $4, 'system')`,
    [f.w.orgId, f.id, -amount, randomUUID()],
  );

const gift = (from: Fighter, to: Fighter, amount: number) =>
  sendGift(
    pool,
    from.w.scope,
    { sub: from.sub, access: "member" },
    { requestId: randomUUID(), memberId: to.id, amount, message: "hi" },
  );

/** Queues `first` and then `second` behind a lock on the member's row, then lets them go. */
function behindMember<A, B>(f: Fighter, first: () => Promise<A>, second: () => Promise<B>) {
  return withHolder(async (holder) => {
    await holdMember(holder, f);
    const a = first();
    await waiting(pool, 1);
    const b = second();
    await waiting(pool, 2);
    await holder.query("commit");
    return [await a, await b] as const;
  });
}

describe("start (db)", () => {
  it("stores the play and takes 50 cookies", async () => {
    const { w, f } = await world();
    const input = startInput(f);
    const r = await startPlay(pool, w.scope, f.caller, input, w.deps, true);
    const play = playOf(r);
    expect(code(r)).toBe(201);
    expect(play).toMatchObject({
      opponent: "cat",
      status: "running",
      rulesVersion: 1,
      fee: 50,
      reward: 50,
    });
    const { rows } = await pool.query(
      `select *, week = date_trunc('week', started_at at time zone 'Asia/Ho_Chi_Minh')::date as week_ok
       from tug_plays where id = $1`,
      [play.id],
    );
    const row = rows[0];
    expect(row).toMatchObject({
      org_id: w.orgId,
      room_id: w.room,
      tile_x: 5,
      tile_y: 5,
      member_id: f.id,
      opponent: 1,
      request_id: input.requestId,
      week_ok: true,
    });
    expect(Number(row.seed)).toBe(play.seed);
    expect(row.match_ends_at - row.started_at).toBe(18_000);
    expect(row.result_until - row.match_ends_at).toBe(120_000);
    expect(await tugLedger(w)).toEqual([[f.id, "tug_play", -50, play.id]]);
    expect(await balanceOf(f)).toBe(50);
    await moneyOk(w);
  });

  it("a balance of exactly 50 works, 49 does not", async () => {
    const { w, f } = await world(50);
    expect(code(await start(f))).toBe(201);
    expect(await balanceOf(f)).toBe(0);
    const poor = await addPlayer(w, { balance: 49 });
    await placeMachine(w, w.room, 5, 9);
    await refused(w, () => start(poor, { y: 9 }), { status: 422, code: "not_enough_points" });
    await moneyOk(w);
  });

  it("exactly one signal, sent with the commit; none for a refusal", async () => {
    const { w, f } = await world();
    const listener = new pg.Client({ connectionString: inject("simapTestDbUrl") });
    await listener.connect();
    const signals: string[] = [];
    let marked = () => {};
    const marker = new Promise<void>((resolve) => (marked = resolve));
    listener.on("notification", (n) => {
      if (n.payload === "marker") marked();
      else signals.push(n.payload!);
    });
    try {
      await listener.query(`listen ${ROOM_EVENTS_CHANNEL}`);
      expect(code(await start(f, { opponent: "dragon" }))).toBe("opponent_locked");
      expect(code(await start(f))).toBe(201);
      await pool.query("select pg_notify($1, 'marker')", [ROOM_EVENTS_CHANNEL]);
      await marker;
      expect(signals.filter((s) => s.includes(w.orgId))).toEqual([
        buildRoomSignal(w.orgId, w.room, "tug"),
      ]);
    } finally {
      await listener.end();
    }
  });

  it("a failed ledger insert leaves no play", async () => {
    const { w, f } = await world();
    const broken = {
      connect: async () => {
        const c = await pool.connect();
        return {
          query: (text: string, values?: unknown[]) =>
            text.includes("insert into points_ledger")
              ? Promise.reject(new Error("boom"))
              : c.query(text, values),
          release: () => c.release(),
        };
      },
    };
    await expect(startPlay(broken, w.scope, f.caller, startInput(f), w.deps, true)).rejects.toThrow(
      "boom",
    );
    expect(await tugCounts(w)).toMatchObject({ plays: 0 });
    expect(await balanceOf(f)).toBe(100);
  });
});

describe("not available (db)", () => {
  it("a stored on starts nothing and takes nothing when `available` is false", async () => {
    const { w, f } = await world();
    await refused(w, () => startPlay(pool, w.scope, f.caller, startInput(f), w.deps, false), {
      status: 409,
      code: "tug_off",
    });
    expect(await tugLedger(w)).toEqual([]);
  });
});

describe("stays off, the default flag (db)", () => {
  it("no row and a stored off start nothing; a stored on starts", async () => {
    const { w, f } = await world();
    const play = () => startPlay(pool, w.scope, f.caller, startInput(f), w.deps);
    const off = { status: 409, code: "tug_off" };
    await pool.query("delete from tug_settings where org_id = $1", [w.orgId]);
    await refused(w, play, off);
    await tugSwitch(w, false);
    await refused(w, play, off);
    expect(await tugLedger(w)).toEqual([]);
    await tugSwitch(w, true);
    expect(code(await play())).toBe(201);
  });
});

type Ctx = { w: World; f: Fighter; input: Parameters<typeof start>[1] };
type Breaker = [string, (c: Ctx) => Promise<unknown>];

/** Every start refusal after the replay and the room, in the service's order. */
const BREAKERS: Breaker[] = [
  ["points_off", ({ w }) => pointsOff(w)],
  ["tug_off", ({ w }) => tugSwitch(w, false)],
  ["event_running", ({ w }) => eventOn(w)],
  ["tug_rules_changed", async (c) => (c.input = { ...c.input, rulesVersion: 2 })],
  ["no_machine", ({ w }) => removeMachines(w)],
  ["not_checked_in", ({ f }) => checkOut(f)],
  [
    "not_checked_in_here",
    async ({ w, f }) => moveTo(f, await addMachineRoom(w, `M${randomUUID().slice(0, 6)}`)),
  ],
  ["too_far", ({ f }) => standAt(f, 15, 15)],
  ["already_playing", ({ w, f }) => seedPlay(f, { y: 9, room: w.room, startedAt: new Date() })],
  ["opponent_locked", async (c) => (c.input = { ...c.input, opponent: "buffalo" })],
  ["not_enough_points", async ({ f }) => spend(f, (await balanceOf(f)) - 49)],
  ["machine_busy", async ({ w }) => seedPlay(await addPlayer(w), { startedAt: new Date() })],
];

const ctx = async (): Promise<Ctx> => ({ ...(await world(200)), input: {} });

describe("every refusal writes nothing (db)", () => {
  it("one case per refusal", async () => {
    for (const [name, apply] of BREAKERS) {
      const c = await ctx();
      await apply(c);
      await refused(c.w, () => start(c.f, c.input), { code: name });
    }
  }, 60_000);

  it("refusal order: of two reasons the earlier one is told", async () => {
    for (let i = 0; i + 1 < BREAKERS.length; i++) {
      const [first, applyFirst] = BREAKERS[i]!;
      const [second, applySecond] = BREAKERS[i + 1]!;
      const c = await ctx();
      // The later reason first: setting it up may need what the earlier one takes away.
      await applySecond(c);
      await applyFirst(c);
      expect(code(await start(c.f, c.input)), `${first} before ${second}`).toBe(first);
    }
  }, 60_000);

  it("D86, a member who left or asked for removal, a deactivated member", async () => {
    const { w, f } = await world();
    await refused(
      w,
      () =>
        startPlay(
          pool,
          w.scope,
          { ...f.caller, access: "super_admin" },
          startInput(f),
          w.deps,
          true,
        ),
      { status: 422, code: "not_allowed" },
    );
    for (const set of [
      "left_org_at = now()",
      "removal_requested_at = now()",
      "status = 'deactivated'",
    ]) {
      const g = await addPlayer(w);
      await setMember(g, set);
      await refused(w, () => start(g), { status: 422, code: "not_allowed" });
    }
  });

  it("a disabled room is 404 for a User and no_machine for an Admin", async () => {
    const { w, f } = await world();
    await disableRoom(w, w.room);
    await refused(w, () => start(f), { status: 404, code: "not_found" });
    const admin = { ...f, caller: { ...f.caller, tier: "admin" as const } };
    await refused(w, () => start(admin), { status: 409, code: "no_machine" });
  });
});

describe("one at a time (db)", () => {
  it("two members on one machine: one play, one fee", async () => {
    const { w, f } = await world();
    const g = await addPlayer(w);
    const rs = await withHolder(async (holder) => {
      await holdMachine(holder, w);
      const sent = [start(f), start(g)];
      await waiting(pool, 2);
      await holder.query("commit");
      return Promise.all(sent);
    });
    expect(rs.map(code).sort()).toEqual([201, "machine_busy"]);
    expect((await tugLedger(w)).length).toBe(1);
    expect((await balanceOf(f)) + (await balanceOf(g))).toBe(150);
    await moneyOk(w);
  });

  it("busy is read after the lock, not with it", async () => {
    const { w, f } = await world();
    const other = await addPlayer(w);
    const r = await withHolder(async (holder) => {
      await holdMachine(holder, w);
      await holder.query(
        `insert into tug_plays (org_id, room_id, tile_x, tile_y, member_id, opponent, week, fee, reward, rules_version,
           seed, request_id, started_at, match_ends_at, result_until)
         select $1, $2, 5, 5, $3, 1, date_trunc('week', t.at at time zone 'Asia/Ho_Chi_Minh')::date, 50, 50, 1, 1,
           gen_random_uuid(), t.at, t.at + interval '18 seconds', t.at + interval '138 seconds'
         from (select clock_timestamp() as at) t`,
        [w.orgId, w.room, other.id],
      );
      const sent = start(f);
      await waiting(pool, 1);
      await holder.query("commit");
      return sent;
    });
    expect(code(r)).toBe("machine_busy");
    expect(await balanceOf(f)).toBe(100);
    expect(await tugLedger(w)).toEqual([]);
  });

  it("one member on two machines: one play, one fee", async () => {
    const { w, f } = await world(50);
    await placeMachine(w, w.room, 5, 9);
    const rs = await behindMember(
      f,
      () => start(f),
      () => start(f, { y: 9 }),
    );
    expect(rs.map(code).sort()).toEqual([201, "already_playing"]);
    expect(await balanceOf(f)).toBe(0);
    await moneyOk(w);
  });

  it("free again: at once after a result, and after the match time without one", async () => {
    const { w, f } = await world(200);
    const g = await addPlayer(w);
    // Started 15 s ago: 3 s of match time are left, and this input has already been playable.
    const p = await seedPlay(f, { startedAt: new Date(Date.now() - 15_000) });
    await refused(w, () => start(g), { code: "machine_busy" });
    expect(code(await send(f, p.id, winning(p)))).toBe(200);
    expect(code(await start(g))).toBe(201);

    const lone = await world(200);
    const overdue = await seedPlay(lone.f);
    const next = playOf(await start(lone.f));
    expect(next.status).toBe("running");
    expect(await playRow(lone.w, overdue.id)).toMatchObject({
      status: "unfinished",
      input: null,
      reward_paid: false,
    });
    expect(await balanceOf(lone.f)).toBe(100);
    await moneyOk(lone.w);
    await moneyOk(w);
  });
});

describe("against other spends (db)", () => {
  it("a start and a gift of the same 50 cookies: only one succeeds, in both orders", async () => {
    const first = await world(50);
    const to = await addPlayer(first.w);
    const [g, s] = await behindMember(
      first.f,
      () => gift(first.f, to, 50),
      () => start(first.f),
    );
    expect([g.ok, code(s)]).toEqual([true, "not_enough_points"]);
    expect(await balanceOf(first.f)).toBe(0);
    await moneyOk(first.w);

    const second = await world(50);
    const other = await addPlayer(second.w);
    const [s2, g2] = await behindMember(
      second.f,
      () => start(second.f),
      () => gift(second.f, other, 50),
    );
    expect([code(s2), g2.ok]).toEqual([201, false]);
    expect(await balanceOf(second.f)).toBe(0);
    await moneyOk(second.w);
  });

  it("a start against an event hold, in both orders: never below 0", async () => {
    const hold = (w: World) => holdAllCookies(pool, w.scope, { sub: randomUUID() }, randomUUID());

    const first = await world(50);
    const [h, s] = await behindMember(
      first.f,
      () => hold(first.w),
      () => start(first.f),
    );
    expect([h.ok, code(s)]).toEqual([true, "not_enough_points"]);
    expect(await balanceOf(first.f)).toBe(0);
    await moneyOk(first.w);

    const second = await world(80);
    const [s2, h2] = await behindMember(
      second.f,
      () => start(second.f),
      () => hold(second.w),
    );
    expect([code(s2), h2.ok]).toEqual([201, true]);
    expect(await balanceOf(second.f)).toBe(0);
    await moneyOk(second.w);
  });
});

describe("result (db)", () => {
  it("the server decides: tap and hold, won and lost; a wrong hold is replayed as sent", async () => {
    for (const hold of [false, true]) {
      const { w, f } = await world();
      const p = await seedPlay(f);
      const input = winning(p, hold);
      expect(await send(f, p.id, input)).toEqual({
        ok: true,
        status: 200,
        value: { play: { id: p.id, opponent: "cat", status: "won", reward: 50, rewardPaid: true } },
      });
      expect(await playRow(w, p.id)).toMatchObject({ status: "won", hold, input: input.input });
      expect(await balanceOf(f)).toBe(100);
      await moneyOk(w);
    }
    const { w, f } = await world();
    const p = await seedPlay(f);
    const r = await send(f, p.id, losing(p));
    expect(r.ok && r.value.play).toMatchObject({ status: "lost", rewardPaid: false });
    expect(await balanceOf(f)).toBe(50);
    await moneyOk(w);

    // Tap input sent as hold is another match.
    const other = await world();
    const q = await seedPlay(other.f);
    const r2 = await send(other.f, q.id, { ...winning(q), hold: true });
    expect(await playRow(other.w, q.id)).toMatchObject({ hold: true });
    expect(r2.ok).toBe(true);
    await moneyOk(other.w);
  });

  it("refused input writes nothing and the right input is then accepted", async () => {
    const { w, f } = await world();
    const p = await seedPlay(f);
    for (const input of [[5, 4], [300], Array(1001).fill(1), ["1"], [1.5], [-1]]) {
      await refused(w, () => send(f, p.id, { hold: false, input }), {
        status: 422,
        code: "invalid_timeline",
      });
    }
    // Started a second ago: no match can have been played yet.
    const early = await world();
    const q = await seedPlay(early.f, { startedAt: new Date(Date.now() - 1000) });
    await refused(early.w, () => send(early.f, q.id, winning(q)), { code: "invalid_timeline" });
    expect(await playRow(early.w, q.id)).toMatchObject({ status: "running", ended_at: null });

    expect(await playRow(w, p.id)).toMatchObject({ status: "running", ended_at: null });
    expect(code(await send(f, p.id, winning(p)))).toBe(200);
    await moneyOk(w);
  });

  it("unknown rules version: unavailable, no write, still running", async () => {
    const { w, f } = await world();
    const p = await seedPlay(f, { rulesVersion: 99 });
    await refused(w, () => send(f, p.id, { hold: false, input: [] }), {
      status: 503,
      code: "unavailable",
    });
    expect(await playRow(w, p.id)).toMatchObject({ status: "running" });
  });

  it("one reward per paid win: the second win of the week pays nothing", async () => {
    const { w, f } = await world(300);
    const a = await seedPlay(f);
    expect(code(await send(f, a.id, winning(a)))).toBe(200);
    const b = await seedPlay(f);
    const again = await send(f, b.id, winning(b));
    expect(again.ok && again.value.play).toMatchObject({ status: "won", rewardPaid: false });
    const c = await seedPlay(f, { opponent: "buffalo" });
    const next = await send(f, c.id, winning(c));
    expect(next.ok && next.value.play).toMatchObject({ reward: 100, rewardPaid: true });
    expect(await balanceOf(f)).toBe(300 - 150 + 50 + 100);
    await moneyOk(w);
  });

  it("the same result twice in parallel: identical answers, one reward", async () => {
    const { w, f } = await world();
    const p = await seedPlay(f);
    const input = winning(p);
    const [a, b] = await behindMember(
      f,
      () => send(f, p.id, input),
      () => send(f, p.id, input),
    );
    expect(a).toEqual(b);
    expect(a.ok).toBe(true);
    expect(await balanceOf(f)).toBe(100);
    await moneyOk(w);
  });

  it("a result and a new start in parallel, both orders", async () => {
    const first = await world();
    const p = await seedPlay(first.f);
    const [r, s] = await behindMember(
      first.f,
      () => send(first.f, p.id, winning(p)),
      () => start(first.f),
    );
    expect([code(r), code(s)]).toEqual([200, 201]);
    expect(await balanceOf(first.f)).toBe(50);
    await moneyOk(first.w);

    const second = await world();
    const q = await seedPlay(second.f);
    const [s2, r2] = await behindMember(
      second.f,
      () => start(second.f),
      () => send(second.f, q.id, winning(q)),
    );
    expect([code(s2), code(r2)]).toEqual([201, "play_closed"]);
    expect(await playRow(second.w, q.id)).toMatchObject({ status: "unfinished" });
    expect(await balanceOf(second.f)).toBe(0);
    await moneyOk(second.w);
  });

  it("Sunday midnight: a play counts for the week it started in", async () => {
    const { rows } = await pool.query(
      `select (date_trunc('week', clock_timestamp() at time zone 'Asia/Ho_Chi_Minh') - interval '1 second')
         at time zone 'Asia/Ho_Chi_Minh' as sunday`,
    );
    const old = { startedAt: rows[0].sunday as Date, resultUntil: new Date(Date.now() + 60_000) };

    // Pays for the old week although this week's cat is already paid.
    const paid = await world(200);
    await seedPaidWin(paid.f);
    const p = await seedPlay(paid.f, old);
    const r = await send(paid.f, p.id, winning(p));
    expect(r.ok && r.value.play).toMatchObject({ status: "won", rewardPaid: true });
    await moneyOk(paid.w);

    // Does not open the next opponent this week.
    const fresh = await world(200);
    const q = await seedPlay(fresh.f, old);
    expect(code(await send(fresh.f, q.id, winning(q)))).toBe(200);
    const mine = await readMyTug(pool, fresh.w.scope, fresh.f.caller, true);
    expect(mine.opponents.map((o) => o.state).slice(0, 2)).toEqual(["open", "locked"]);
    await refused(fresh.w, () => start(fresh.f, { opponent: "buffalo" }), {
      code: "opponent_locked",
    });
    await moneyOk(fresh.w);
  });

  it("late: accepted until the deadline with everything off and the machine gone", async () => {
    const { w, f } = await world();
    const p = await seedPlay(f, { startedAt: new Date(Date.now() - 130_000) });
    await pointsOff(w);
    await tugSwitch(w, false);
    await eventOn(w);
    await checkOut(f);
    await removeMachines(w);
    await setMember(f, "removal_requested_at = now()");
    const r = await send(f, p.id, winning(p));
    expect(r.ok && r.value.play).toMatchObject({ status: "won", rewardPaid: true });
    await moneyOk(w);
  });

  it("after the deadline: play_closed, no refund", async () => {
    const { w, f } = await world();
    const p = await seedPlay(f, { startedAt: new Date(Date.now() - 139_000) });
    await refused(w, () => send(f, p.id, winning(p)), { status: 409, code: "play_closed" });
    expect(await playRow(w, p.id)).toMatchObject({ status: "running" });
    expect(await balanceOf(f)).toBe(50);
    await moneyOk(w);
  });
});

describe("re-sends (db)", () => {
  const same = (r: StartResult) => (r.ok ? [r.status, r.value.play] : r.code);

  it("a start: the first play and one fee, whatever the body says, also with the game off", async () => {
    const { w, f } = await world();
    const requestId = randomUUID();
    const first = playOf(await start(f, { requestId }));
    expect(same(await start(f, { requestId }))).toEqual([200, first]);
    expect(
      same(await start(f, { requestId, opponent: "dragon", x: 1, y: 1, rulesVersion: 9 })),
    ).toEqual([200, first]);
    await tugSwitch(w, false);
    await pointsOff(w);
    expect(same(await start(f, { requestId }))).toEqual([200, first]);
    expect((await tugLedger(w)).length).toBe(1);
    await moneyOk(w);
  });

  it("two starts with one request id in parallel: one play", async () => {
    const { w, f } = await world();
    const requestId = randomUUID();
    const rs = await behindMember(
      f,
      () => start(f, { requestId }),
      () => start(f, { requestId }),
    );
    expect(rs.map(code)).toEqual([201, 200]);
    expect(playOf(rs[0])).toEqual(playOf(rs[1]));
    expect(await balanceOf(f)).toBe(50);
    await moneyOk(w);
  });

  it("a start re-sent after the result or after unfinished returns that play", async () => {
    const { w, f } = await world(200);
    const p = await seedPlay(f);
    await send(f, p.id, winning(p));
    expect(playOf(await start(f, { requestId: p.requestId }))).toMatchObject({
      id: p.id,
      status: "won",
    });
    const q = await seedPlay(f);
    playOf(await start(f));
    expect(playOf(await start(f, { requestId: q.requestId }))).toMatchObject({
      id: q.id,
      status: "unfinished",
    });
    await moneyOk(w);
  });

  it("a result: the first answer, with the same or another body, also after the deadline", async () => {
    const { w, f } = await world();
    const p = await seedPlay(f);
    const first = await send(f, p.id, winning(p));
    expect(await send(f, p.id, winning(p))).toEqual(first);
    expect(await send(f, p.id, losing(p))).toEqual(first);
    expect(await send(f, p.id, { hold: true, input: [9, 1] })).toEqual(first);
    expect(await balanceOf(f)).toBe(100);
    await moneyOk(w);

    // Ended in time, asked again long after.
    const old = await world();
    const q = await seedPlay(old.f, { startedAt: new Date(Date.now() - 600_000) });
    await pool.query(
      `update tug_plays set status = 'lost', ended_at = match_ends_at, hold = false, input = '{}' where id = $1`,
      [q.id],
    );
    const r = await send(old.f, q.id, winning(q));
    expect(r.ok && r.value.play).toMatchObject({ status: "lost", rewardPaid: false });
    await moneyOk(old.w);
  });
});

describe("org scope (db)", () => {
  it("another org's room or play is 404 and unchanged; so is another member's play", async () => {
    const { w, f } = await world();
    const away = await world();
    const p = await seedPlay(away.f);
    await refused(w, () => start(f, { roomId: away.w.room }), { status: 404, code: "not_found" });
    await refused(away.w, () => send(f, p.id, winning(p)), { status: 404, code: "not_found" });
    const colleague = await addPlayer(away.w);
    await refused(away.w, () => send(colleague, p.id, winning(p)), {
      status: 404,
      code: "not_found",
    });
    await refused(w, () => send(f, randomUUID(), winning(p)), { code: "not_found" });
    expect(await playRow(away.w, p.id)).toMatchObject({ status: "running" });
    await moneyOk(away.w);
  });
});
