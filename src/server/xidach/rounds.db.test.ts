import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { buildRoomSignal, ROOM_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import { holdAllCookies, returnHeldCookies } from "@/server/points/event-hold";
import { sendGift } from "@/server/points/gifts";
import { assertTestDb, testPool, waitForLockWait } from "@/test/db/fixtures";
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
  addEmptyRound,
  addFinishedRound,
  addPlayer,
  age,
  addTable,
  bet,
  cancel,
  code,
  deal,
  dealDeck,
  enlargeTable,
  lapse,
  open,
  opened,
  roundOf,
  roundRow,
  spend,
  stand,
  TERMS,
  xidachCounts,
  xidachLedger,
  xidachSwitch,
  xidachWorld,
} from "@/test/db/xidach";
import { openRound, placeBet, type XidachResult } from "./rounds";
import { settleXidachQuietly } from "./settle";
import { shuffledDeck } from "./shuffle";

// SIM-283: GAM-15 open, bet and cancel against a real database. SIM-284: the sixth bet deals, the event hold.

vi.mock("./shuffle", async (original) => {
  const real = await original<typeof import("./shuffle")>();
  return { shuffledDeck: vi.fn(real.shuffledDeck) };
});

/** Seventeens against an 18, so a sixth bet never goes straight to the reveal. */
const PLAIN_DECK = dealDeck(
  [
    ["KS", "7S"],
    ["KD", "7D"],
    ["KC", "7C"],
    ["QS", "7H"],
    ["9S", "8S"],
    ["9D", "8D"],
  ],
  ["KH", "8H"],
);

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});
afterEach(() => {
  vi.mocked(shuffledDeck).mockReset();
});

const codes = (rs: XidachResult[]) => rs.map(code).sort();

async function world() {
  const w = await xidachWorld(pool);
  return { w, banker: await addPlayer(w, { balance: 200 }) };
}

/** A refusal writes nothing. */
async function refused(w: World, act: () => Promise<XidachResult>, expected: object) {
  const before = await xidachCounts(w);
  expect(await act()).toMatchObject({ ok: false, ...expected });
  expect(await xidachCounts(w)).toEqual(before);
}

const holdOff = (w: World) => enablePoints(pool, w.orgId, false);
const eventOn = (w: World) =>
  pool.query("update points_settings set event_ranking_on = true where org_id = $1", [w.orgId]);
const removeTable = (w: World) =>
  pool.query("delete from layout_fixtures where org_id = $1 and room_id = $2", [w.orgId, w.room]);
const tooMany = async (f: Fighter) => {
  for (let s = 1; s <= 5; s++) await addEmptyRound(f, s * 60);
};

/** Waits until `n` backends of the test database wait on a lock. */
async function waiting(n: number): Promise<void> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const { rows } = await pool.query(
      `select count(*)::int as n from pg_stat_activity
       where datname = current_database() and wait_event_type = 'Lock' and pid <> pg_backend_pid()`,
    );
    if (rows[0].n >= n) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("no lock wait");
}

async function withHolder<T>(fn: (holder: pg.Client) => Promise<T>): Promise<T> {
  const holder = new pg.Client({ connectionString: inject("simapTestDbUrl") });
  await holder.connect();
  try {
    await holder.query("begin");
    return await fn(holder);
  } finally {
    await holder.query("rollback");
    await holder.end();
  }
}

describe("the XIDACH_AVAILABLE flag (db)", () => {
  it("a stored on opens and takes nothing with `available` false", async () => {
    const { w, banker } = await world();
    const input = { requestId: randomUUID(), roomId: w.room, ...TERMS };
    await refused(w, () => openRound(pool, w.scope, banker.caller, input, w.deps, false), {
      status: 409,
      code: "xidach_off",
    });
    const id = await opened(banker);
    const player = await addPlayer(w);
    const stake = () => ({ requestId: randomUUID(), bet: 5 });
    await refused(w, () => placeBet(pool, w.scope, player.caller, id, stake(), w.deps, false), {
      status: 409,
      code: "xidach_off",
    });
  });

  it("opens and takes a bet with the default", async () => {
    const { w, banker } = await world();
    const input = { requestId: randomUUID(), roomId: w.room, ...TERMS };
    const id = roundOf(await openRound(pool, w.scope, banker.caller, input, w.deps)).id;
    const player = await addPlayer(w);
    roundOf(
      await placeBet(pool, w.scope, player.caller, id, { requestId: randomUUID(), bet: 5 }, w.deps),
    );
    expect(await balanceOf(player)).toBe(90);
  });
});

describe("open (db)", () => {
  it("writes the round and holds the bank", async () => {
    const { w, banker } = await world();
    const r = await open(banker);
    const round = roundOf(r);
    expect(code(r)).toBe(201);
    expect(round).toMatchObject({
      roomId: w.room,
      status: "betting",
      you: "banker",
      minBet: 1,
      maxBet: 50,
      banker: { memberId: banker.id, bank: 100 },
      players: [],
    });
    const row = await roundRow(w, round.id);
    expect(row.deadline_at.getTime() - row.opened_at.getTime()).toBe(60_000);
    expect(await xidachLedger(w)).toEqual([[banker.id, "xidach_hold", -100, round.id]]);
    expect(await balanceOf(banker)).toBe(100);
  });

  it("a bank equal to the whole balance, and the largest bank", async () => {
    const { w, banker } = await world();
    expect(code(await open(banker, { bank: 200 }))).toBe(201);
    expect(await balanceOf(banker)).toBe(0);
    const rich = await addPlayer(w, { balance: 1_000_000_000, room: await addTable(w, "X02") });
    const room = (await pool.query("select room_id from seats where id = $1", [rich.seat])).rows[0]
      .room_id;
    expect(code(await open(rich, { roomId: room, maxBet: 500_000_000, bank: 1_000_000_000 }))).toBe(
      201,
    );
    expect(await balanceOf(rich)).toBe(0);
  });

  it("exactly one signal, sent with the commit; none for a refusal", async () => {
    const { w, banker } = await world();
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
      expect(code(await open(banker, { bank: 500 }))).toBe("not_enough_points");
      await opened(banker);
      await pool.query("select pg_notify($1, 'marker')", [ROOM_EVENTS_CHANNEL]);
      await marker;
      expect(signals.filter((s) => s.includes(w.orgId))).toEqual([
        buildRoomSignal(w.orgId, w.room, "xidach"),
      ]);
    } finally {
      await listener.end();
    }
  });
});

describe("bet (db)", () => {
  it("writes the hand and holds 2 x the bet", async () => {
    const { w, banker } = await world();
    const id = await opened(banker);
    const a = await addPlayer(w);
    const b = await addPlayer(w);
    const first = await bet(a, id, 10);
    expect(code(first)).toBe(201);
    expect(roundOf(first)).toMatchObject({
      you: "player",
      players: [{ memberId: a.id, seat: 1, bet: 10 }],
    });
    expect(roundOf(await bet(b, id, 20)).players.map((p) => p.seat)).toEqual([1, 2]);
    expect((await roundRow(w, id)).bet_total).toBe(30);
    expect([await balanceOf(a), await balanceOf(b)]).toEqual([80, 60]);
    const ledger = await xidachLedger(w);
    expect(ledger.map((r) => [r[0], r[1], r[2]])).toEqual([
      [banker.id, "xidach_hold", -100],
      [a.id, "xidach_hold", -20],
      [b.id, "xidach_hold", -40],
    ]);
    const hands = await pool.query("select id, member_id from xidach_hands where round_id = $1", [
      id,
    ]);
    for (const h of hands.rows) {
      expect(ledger.find((r) => r[0] === h.member_id)![3]).toBe(h.id);
    }
  });

  it("bank limit: the highest bet that still fits, and 0 below the lowest", async () => {
    const { w, banker } = await world();
    const id = await opened(banker, { minBet: 10 });
    const [a, b] = [await addPlayer(w), await addPlayer(w)];
    roundOf(await bet(a, id, 30));
    await refused(w, () => bet(b, id, 21), { status: 422, code: "bank_limit", cap: 20 });
    roundOf(await bet(b, id, 15));
    const c = await addPlayer(w);
    await refused(w, () => bet(c, id, 10), { status: 422, code: "bank_limit", cap: 0 });
  });

  it("a bet is still taken when the banker has left", async () => {
    const { w, banker } = await world();
    const id = await opened(banker);
    await checkOut(banker);
    expect(code(await bet(await addPlayer(w), id))).toBe(201);
  });
});

type Ctx = { w: World; banker: Fighter; f: Fighter; id: string };
type Breaker = [string, (c: Ctx) => Promise<unknown>];

/** Every open refusal after the replay, in the service's order. */
const OPEN_BREAKERS: Breaker[] = [
  ["points_off", ({ w }) => holdOff(w)],
  ["xidach_off", ({ w }) => xidachSwitch(w, false)],
  ["event_running", ({ w }) => eventOn(w)],
  ["no_table", ({ w }) => removeTable(w)],
  ["not_checked_in", ({ f }) => checkOut(f)],
  [
    "not_checked_in_here",
    async ({ w, f }) => moveTo(f, await addTable(w, `M${randomUUID().slice(0, 6)}`)),
  ],
  ["too_far", ({ f }) => standAt(f, 15, 15)],
  [
    "already_playing",
    async ({ w, f }) => {
      const other = await addTable(w, `P${randomUUID().slice(0, 6)}`);
      await moveTo(f, other);
      await opened(f, { roomId: other, bank: 2, maxBet: 1 });
      await moveTo(f, w.room);
    },
  ],
  ["table_busy", async ({ w }) => opened(await addPlayer(w))],
  ["not_enough_points", async ({ f }) => spend(f, (await balanceOf(f)) - 50)],
  ["too_many_rounds", ({ f }) => tooMany(f)],
];

/** Every bet refusal after the replay and the round lookup. */
const BET_BREAKERS: Breaker[] = [
  ["round_gone", async ({ banker, id }) => roundOf(await cancel(banker, id))],
  ["points_off", ({ w }) => holdOff(w)],
  ["xidach_off", ({ w }) => xidachSwitch(w, false)],
  ["event_running", ({ w }) => eventOn(w)],
  ["no_table", ({ w }) => removeTable(w)],
  ["not_checked_in", ({ f }) => checkOut(f)],
  [
    "not_checked_in_here",
    async ({ w, f }) => moveTo(f, await addTable(w, `M${randomUUID().slice(0, 6)}`)),
  ],
  ["too_far", ({ f }) => standAt(f, 15, 15)],
  [
    "already_playing",
    async ({ w, f }) => {
      const other = await addTable(w, `P${randomUUID().slice(0, 6)}`);
      await moveTo(f, other);
      await opened(f, { roomId: other, bank: 2, maxBet: 1 });
      await moveTo(f, w.room);
    },
  ],
  ["bet_out_of_range", async () => {}],
  ["bank_limit", async ({ w, id }) => roundOf(await bet(await addPlayer(w), id, 45))],
  ["not_enough_points", async ({ f }) => spend(f, (await balanceOf(f)) - 1)],
];

/** Pairs that cannot both be true: a checked-out member is in no room and at no distance. */
const EXCLUSIVE = ["not_checked_in not_checked_in_here"];

async function ctxFor(): Promise<Ctx> {
  const { w, banker } = await world();
  return { w, banker, f: await addPlayer(w), id: "" };
}

describe("open and bet refusals (db)", () => {
  it.each(OPEN_BREAKERS)("open: %s writes nothing", async (expected, apply) => {
    const c = await ctxFor();
    await apply(c);
    await refused(c.w, () => open(c.f), { code: expected });
  });

  it.each(BET_BREAKERS)("bet: %s writes nothing", async (expected, apply) => {
    const c = await ctxFor();
    c.id = await opened(c.banker);
    await apply(c);
    const amount = expected === "bet_out_of_range" ? 51 : 10;
    await refused(c.w, () => bet(c.f, c.id, amount), { code: expected });
  });

  it("statuses", async () => {
    const c = await ctxFor();
    await checkOut(c.f);
    await refused(c.w, () => open(c.f), { status: 409, code: "not_checked_in" });
    const far = await addPlayer(c.w);
    await standAt(far, 15, 15);
    await refused(c.w, () => open(far), { status: 422, code: "too_far" });
  });

  it("grant account, bad terms, a deactivated member and a member without cookies", async () => {
    const { w, banker } = await world();
    const grantAccount = {
      ...banker,
      caller: { ...banker.caller, access: "super_admin" as const },
    };
    await refused(w, () => open(grantAccount, { minBet: 0 }), { code: "not_allowed" });
    await refused(w, () => open(banker, { minBet: 0 }), { code: "invalid_range" });
    await refused(w, () => open(banker, { bank: 99 }), { code: "bank_too_small" });
    const id = await opened(banker);
    await refused(w, () => bet(grantAccount, id), { code: "not_allowed" });
    await refused(w, () => cancel(grantAccount, id), { code: "not_allowed" });
    const poor = await addPlayer(w, { balance: 19 });
    await refused(w, () => bet(poor, id, 10), { status: 422, code: "not_enough_points" });
    const left = await addPlayer(w);
    await pool.query("update members set left_org_at = now() where id = $1", [left.id]);
    await refused(w, () => bet(left, id), { code: "not_allowed" });
    await refused(w, () => open(left), { code: "not_allowed" });
  });

  it("a disabled room: 404 for a User, no_table for an Admin", async () => {
    const { w, banker } = await world();
    const id = await opened(banker);
    const player = await addPlayer(w);
    await disableRoom(w, w.room);
    const admin = { ...player, caller: { ...player.caller, tier: "admin" as const } };
    await refused(w, () => bet(player, id), { status: 404, code: "not_found" });
    await refused(w, () => bet(admin, id), { status: 409, code: "no_table" });
    await refused(w, () => open(player), { status: 404, code: "not_found" });
    await refused(w, () => open(admin), { status: 409, code: "no_table" });
  });

  it("an overdue round is refused without a write: gone without a bet, started with one", async () => {
    const { w, banker } = await world();
    const id = await opened(banker);
    const player = await addPlayer(w);
    await lapse(w, id);
    await refused(w, () => bet(player, id), { status: 409, code: "round_gone" });
    expect((await roundRow(w, id)).status).toBe("betting");

    const other = await world();
    const second = await opened(other.banker);
    roundOf(await bet(await addPlayer(other.w), second));
    const late = await addPlayer(other.w);
    await lapse(other.w, second);
    await refused(other.w, () => bet(late, second), { status: 409, code: "round_started" });
  });

  it("an unknown round is 404", async () => {
    const { w } = await world();
    const player = await addPlayer(w);
    await refused(w, () => bet(player, randomUUID()), { status: 404, code: "not_found" });
    await refused(w, () => cancel(player, randomUUID()), { status: 404, code: "not_found" });
    await refused(w, () => open(player, { roomId: randomUUID() }), { code: "not_found" });
  });
});

describe("refusal order (db)", () => {
  async function pairs(
    breakers: Breaker[],
    setup: () => Promise<Ctx>,
    act: (c: Ctx) => Promise<XidachResult>,
  ) {
    for (let i = 0; i + 1 < breakers.length; i++) {
      const [first, applyFirst] = breakers[i]!;
      const [second, applySecond] = breakers[i + 1]!;
      if (EXCLUSIVE.includes(`${first} ${second}`)) continue;
      const c = await setup();
      // The later reason first: setting it up may need what the earlier one takes away.
      await applySecond(c);
      await applyFirst(c);
      expect(code(await act(c)), `${first} before ${second}`).toBe(first);
    }
  }

  it("open", async () => {
    await pairs(OPEN_BREAKERS, ctxFor, (c) => open(c.f));
  }, 60_000);

  it("bet", async () => {
    // A cancelled round takes no bets, so round_gone is paired by hand below.
    const rest = BET_BREAKERS.slice(1);
    const setup = async () => {
      const c = await ctxFor();
      c.id = await opened(c.banker);
      return c;
    };
    const at = (n: string) => rest.findIndex((b) => b[0] === n);
    await pairs(rest.slice(0, at("already_playing") + 1), setup, (c) => bet(c.f, c.id, 10));
    // Already playing before the range; the range before the bank; the bank before the balance.
    await pairs(rest.slice(at("already_playing"), at("bet_out_of_range") + 1), setup, (c) =>
      bet(c.f, c.id, 51),
    );
    const c = await setup();
    roundOf(await bet(await addPlayer(c.w), c.id, 45));
    await spend(c.f, 99);
    expect(code(await bet(c.f, c.id, 51))).toBe("bet_out_of_range");
    expect(code(await bet(c.f, c.id, 10))).toBe("bank_limit");

    const gone = await setup();
    roundOf(await cancel(gone.banker, gone.id));
    await holdOff(gone.w);
    expect(code(await bet(gone.f, gone.id))).toBe("round_gone");
  }, 60_000);
});

describe("parallel spends (db)", () => {
  it("an open and a gift from one balance: one wins", async () => {
    for (let i = 0; i < 5; i++) {
      const { w } = await world();
      const f = await addPlayer(w);
      const to = await addPlayer(w);
      const [o, gift] = await Promise.all([
        open(f),
        sendGift(
          pool,
          w.scope,
          { sub: f.sub, access: "member" },
          { requestId: randomUUID(), memberId: to.id, amount: 100, message: "hi" },
        ),
      ]);
      expect([o.ok, gift.ok].filter(Boolean)).toHaveLength(1);
      expect(await balanceOf(f)).toBe(0);
    }
  });

  it("one member bets at two tables, or opens in one room and bets in another: one wins", async () => {
    for (let i = 0; i < 5; i++) {
      const { w, banker } = await world();
      const room = await addTable(w, "X02");
      const second = await addPlayer(w, { balance: 200, room });
      await moveTo(second, room);
      const a = await opened(banker);
      const b = await opened(second, { roomId: room });
      const player = await addPlayer(w, { balance: 25 });
      expect(
        (await Promise.all([bet(player, a), bet(player, b)])).filter((r) => r.ok),
      ).toHaveLength(1);
      expect(await balanceOf(player)).toBe(5);

      const third = await addTable(w, "X03");
      const both = await addPlayer(w, { balance: 100 });
      const rs = await Promise.all([open(both, { roomId: third }), bet(both, a)]);
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      expect(await balanceOf(both)).toBeGreaterThanOrEqual(0);
    }
  });

  it("one member opens twice at once: one 201, one already_playing", async () => {
    for (let i = 0; i < 5; i++) {
      const { banker } = await world();
      expect(codes(await Promise.all([open(banker), open(banker)]))).toEqual([
        201,
        "already_playing",
      ]);
      expect(await balanceOf(banker)).toBe(100);
    }
  });
});

describe("two openers at one table (db)", () => {
  it("one 201, one table_busy, no hold for the loser", async () => {
    for (let i = 0; i < 8; i++) {
      const { w, banker } = await world();
      const other = await addPlayer(w);
      expect(codes(await Promise.all([open(banker), open(other)]))).toEqual([201, "table_busy"]);
      expect(await xidachLedger(w)).toHaveLength(1);
    }
  });

  it("the unique index answers table_busy when the other round is not yet visible", async () => {
    const { w, banker } = await world();
    const other = await addPlayer(w);
    await withHolder(async (holder) => {
      await holder.query(
        `insert into xidach_rounds (org_id, room_id, banker_id, min_bet, max_bet, bank, request_id, deadline_at)
         values ($1, $2, $3, 1, 50, 100, gen_random_uuid(), now() + interval '1 minute')`,
        [w.orgId, w.room, other.id],
      );
      const pending = open(banker);
      await waiting(1);
      await holder.query("commit");
      expect(await pending).toEqual({ ok: false, status: 409, code: "table_busy" });
    });
    expect(await xidachLedger(w)).toEqual([]);
  });
});

describe("last place; last of the bank (db)", () => {
  it("five hands and two bets: one seat, the sixth bet deals and the loser is late", async () => {
    vi.mocked(shuffledDeck).mockReturnValue(PLAIN_DECK);
    for (let i = 0; i < 3; i++) {
      const { w, banker } = await world();
      const id = await opened(banker);
      for (let n = 0; n < 5; n++) roundOf(await bet(await addPlayer(w), id, 1));
      const [a, b] = [await addPlayer(w), await addPlayer(w)];
      expect(codes(await Promise.all([bet(a, id, 1), bet(b, id, 1)]))).toEqual([
        201,
        "round_started",
      ]);
      expect((await roundRow(w, id)).status).toBe("players");
      const seats = await pool.query(
        "select seat from xidach_hands where round_id = $1 order by seat",
        [id],
      );
      expect(seats.rows.map((r) => r.seat)).toEqual([1, 2, 3, 4, 5, 6]);
    }
  });

  it("two bets that fit alone: one accepted, one bank_limit with what is left", async () => {
    for (let i = 0; i < 5; i++) {
      const { w, banker } = await world();
      const id = await opened(banker);
      const [a, b] = [await addPlayer(w), await addPlayer(w)];
      const rs = await Promise.all([bet(a, id, 30), bet(b, id, 30)]);
      expect(codes(rs)).toEqual([201, "bank_limit"]);
      expect(rs.find((r) => !r.ok)).toMatchObject({ cap: 20 });
      expect((await roundRow(w, id)).bet_total).toBe(30);
      expect((await balanceOf(a)) + (await balanceOf(b))).toBe(140);
    }
  });
});

describe("re-sends (db)", () => {
  it("open and bet: in sequence and in parallel, nothing written again", async () => {
    for (let i = 0; i < 5; i++) {
      const { w, banker } = await world();
      const requestId = randomUUID();
      const rs = await Promise.all([open(banker, { requestId }), open(banker, { requestId })]);
      expect(codes(rs)).toEqual([200, 201]);
      const id = roundOf(rs[0]!).id;
      expect(roundOf(rs[1]!).id).toBe(id);
      const player = await addPlayer(w);
      const betId = randomUUID();
      const bets = await Promise.all([bet(player, id, 10, betId), bet(player, id, 10, betId)]);
      expect(codes(bets)).toEqual([200, 201]);
      const before = await xidachCounts(w);
      expect(code(await open(banker, { requestId }))).toBe(200);
      expect(code(await bet(player, id, 10, betId))).toBe(200);
      expect(await xidachCounts(w)).toEqual(before);
      expect(await balanceOf(player)).toBe(80);
    }
  });

  it("after the round was cancelled and after the game was switched off", async () => {
    const { w, banker } = await world();
    const requestId = randomUUID();
    const id = await opened(banker, { requestId });
    roundOf(await cancel(banker, id));
    await xidachSwitch(w, false);
    const again = await open(banker, { requestId });
    expect(code(again)).toBe(200);
    expect(roundOf(again)).toMatchObject({ id, status: "cancelled", deadlineAt: null });

    await xidachSwitch(w, true);
    const second = await opened(banker);
    const player = await addPlayer(w);
    const betId = randomUUID();
    roundOf(await bet(player, second, 10, betId));
    await xidachSwitch(w, false);
    await checkOut(player);
    expect(code(await bet(player, second, 10, betId))).toBe(200);
  });

  it("a bet id reused for another round is not_allowed", async () => {
    const { w, banker } = await world();
    const id = await opened(banker);
    const player = await addPlayer(w);
    const betId = randomUUID();
    roundOf(await bet(player, id, 10, betId));
    await refused(w, () => bet(player, randomUUID(), 10, betId), {
      status: 422,
      code: "not_allowed",
    });
  });
});

describe("cancel (db)", () => {
  it("returns the bank once, also when repeated or sent twice at once", async () => {
    for (let i = 0; i < 5; i++) {
      const { w, banker } = await world();
      const id = await opened(banker);
      expect(codes(await Promise.all([cancel(banker, id), cancel(banker, id)]))).toEqual([
        200, 200,
      ]);
      const again = await cancel(banker, id);
      expect(roundOf(again)).toMatchObject({ status: "cancelled" });
      expect((await xidachLedger(w)).map((r) => [r[1], r[2], r[3]])).toEqual([
        ["xidach_hold", -100, id],
        ["xidach_return", 100, id],
      ]);
      expect(await balanceOf(banker)).toBe(200);
      expect((await xidachCounts(w)).participants).toBe(0);
    }
  });

  it("against a parallel bet: the bet or the cancel wins, never both", async () => {
    for (let i = 0; i < 10; i++) {
      const { w, banker } = await world();
      const id = await opened(banker);
      const player = await addPlayer(w);
      const [b, c] = await Promise.all([bet(player, id), cancel(banker, id)]);
      expect([b.ok, c.ok].filter(Boolean)).toHaveLength(1);
      expect(code(b.ok ? c : b)).toBe(b.ok ? "round_has_bets" : "round_gone");
      expect(await balanceOf(player)).toBe(b.ok ? 80 : 100);
      expect(await balanceOf(banker)).toBe(b.ok ? 100 : 200);
    }
  });

  it("a stranger is refused without waiting for the round lock", async () => {
    const { w, banker } = await world();
    const id = await opened(banker);
    const stranger = await addPlayer(w);
    await withHolder(async (holder) => {
      await holder.query("select 1 from xidach_rounds where id = $1 for update", [id]);
      expect(await cancel(stranger, id)).toEqual({ ok: false, status: 422, code: "not_allowed" });
    });
  });

  it("works with cookies off, the game off and after checkout", async () => {
    const { w, banker } = await world();
    const id = await opened(banker);
    await holdOff(w);
    await xidachSwitch(w, false);
    await checkOut(banker);
    expect(code(await cancel(banker, id))).toBe(200);
    expect(await balanceOf(banker)).toBe(200);
  });
});

describe("too many rounds (db)", () => {
  it("the sixth empty round opened 60 s apart is refused with the wait", async () => {
    const { w, banker } = await world();
    await tooMany(banker);
    const before = await xidachCounts(w);
    const r = await open(banker);
    expect(r).toMatchObject({ status: 429, code: "too_many_rounds" });
    const wait = !r.ok && r.code === "too_many_rounds" ? r.retryAfterS : 0;
    expect(wait).toBeGreaterThan(290);
    expect(wait).toBeLessThanOrEqual(300);
    expect(await xidachCounts(w)).toEqual(before);
  });

  it("a round with a bet and a round outside the window do not count", async () => {
    const { w, banker } = await world();
    for (let s = 1; s <= 4; s++) await addEmptyRound(banker, s * 60);
    await addEmptyRound(banker, 700);
    await addFinishedRound(banker, await addPlayer(w), w.room, 20_000);
    expect(code(await open(banker))).toBe(201);
  });
});

describe("table busy after a finish (db)", () => {
  it("blocks for 10 s, then not", async () => {
    const { w, banker } = await world();
    const [a, b] = [await addPlayer(w), await addPlayer(w)];
    await addFinishedRound(a, b, w.room, 5_000);
    await refused(w, () => open(banker), { status: 409, code: "table_busy" });
    await pool.query("delete from xidach_participants where org_id = $1", [w.orgId]);
    const other = await world();
    await addFinishedRound(
      await addPlayer(other.w),
      await addPlayer(other.w),
      other.w.room,
      11_000,
    );
    expect(code(await open(other.banker))).toBe(201);
  });
});

describe("event hold (db)", () => {
  const hold = (w: World) => holdAllCookies(pool, w.scope, { sub: randomUUID() }, randomUUID());

  it("an open waits for a hold in progress and then sees the emptied balance", async () => {
    const { w, banker } = await world();
    const other = await addPlayer(w);
    await withHolder(async (holder) => {
      // The hold takes its key, then waits for this member.
      await holder.query("select 1 from members where id = $1 for no key update", [other.id]);
      const held = hold(w);
      await waiting(1);
      const pending = open(banker);
      await waiting(2);
      await holder.query("rollback");
      expect(await held).toMatchObject({ ok: true, status: 201 });
      expect(await pending).toEqual({ ok: false, status: 422, code: "not_enough_points" });
    });
    expect(await balanceOf(banker)).toBe(0);
  });

  const heldRows = async (w: World) =>
    (
      await pool.query(
        "select count(*)::int as n from points_ledger where org_id = $1 and source = 'event_hold'",
        [w.orgId],
      )
    ).rows[0].n;
  const running = { ok: false, status: 409, code: "xidach_running" };

  it("a hold waits for an open and is then refused; nothing held, no deadlock", async () => {
    const { w, banker } = await world();
    await withHolder(async (holder) => {
      await holder.query("select 1 from members where id = $1 for no key update", [banker.id]);
      const pending = open(banker);
      await waiting(1);
      const held = hold(w);
      await waiting(2);
      await holder.query("rollback");
      expect(code(await pending)).toBe(201);
      expect(await held).toEqual(running);
    });
    expect(await heldRows(w)).toBe(0);
    expect(await balanceOf(banker)).toBe(100);
  });

  it("refused while betting, players or banker; allowed in the reveal", async () => {
    vi.mocked(shuffledDeck).mockReturnValue(PLAIN_DECK);
    const { w, banker } = await world();
    const player = await addPlayer(w);
    const id = await opened(banker);
    expect(await hold(w)).toEqual(running);
    roundOf(await bet(player, id));
    expect(await hold(w)).toEqual(running);
    roundOf(await deal(banker, id));
    expect(await hold(w)).toEqual(running);
    roundOf(await stand(player, id));
    expect((await roundRow(w, id)).status).toBe("banker");
    expect(await hold(w)).toEqual(running);
    expect(await heldRows(w)).toBe(0);
    roundOf(await stand(banker, id));
    expect(await hold(w)).toMatchObject({ ok: true, status: 201 });
    expect([await balanceOf(banker), await balanceOf(player)]).toEqual([0, 0]);
  });

  it("an overdue round is resolved first and its returns are in the hold", async () => {
    const { w, banker } = await world();
    const player = await addPlayer(w);
    const id = await opened(banker);
    roundOf(await bet(player, id));
    await age(w, id, 3600);
    // As the route does it.
    await settleXidachQuietly(pool, w.scope, "all");
    expect((await roundRow(w, id)).status).toBe("finished");
    expect(await hold(w)).toMatchObject({ ok: true, status: 201 });
    expect([await balanceOf(banker), await balanceOf(player)]).toEqual([0, 0]);
    const { rows } = await pool.query(
      "select sum(amount)::int as total from points_ledger where org_id = $1 and source = 'event_hold'",
      [w.orgId],
    );
    expect(rows[0].total).toBe(-300);
  });

  it("a re-sent hold still answers 200 and a return works during a round", async () => {
    const { w, banker } = await world();
    const sub = randomUUID();
    const requestId = randomUUID();
    expect(await holdAllCookies(pool, w.scope, { sub }, requestId)).toMatchObject({ status: 201 });
    const rich = await addPlayer(w, { balance: 200 });
    const id = await opened(rich);
    expect(await holdAllCookies(pool, w.scope, { sub }, requestId)).toMatchObject({
      ok: true,
      status: 200,
    });
    expect(await returnHeldCookies(pool, w.scope, { sub }, requestId)).toMatchObject({ ok: true });
    expect(await balanceOf(banker)).toBe(200);
    expect((await roundRow(w, id)).status).toBe("betting");
  });

  it("another org's round does not matter", async () => {
    const theirs = await world();
    await opened(theirs.banker);
    const mine = await world();
    expect(await hold(mine.w)).toMatchObject({ ok: true, status: 201 });
  });
});

describe("org scope (db)", () => {
  it("another org's room and round are 404 for open, bet and cancel", async () => {
    const theirs = await world();
    const id = await opened(theirs.banker);
    const mine = await world();
    const before = await xidachCounts(theirs.w);
    await refused(mine.w, () => open(mine.banker, { roomId: theirs.w.room }), {
      status: 404,
      code: "not_found",
    });
    await refused(mine.w, () => bet(mine.banker, id), { status: 404, code: "not_found" });
    await refused(mine.w, () => cancel(mine.banker, id), { status: 404, code: "not_found" });
    expect(await xidachCounts(theirs.w)).toEqual(before);
  });
});

describe("at the 7 x 5 set (SIM-302, db)", () => {
  async function atSet() {
    const w = await xidachWorld(pool);
    await enlargeTable(w);
    return { w, banker: await addPlayer(w, { balance: 200 }) };
  }

  it.each([
    [3, 3],
    [13, 11],
    [8, 11],
    [13, 7],
  ])("opens and bets from 2 tiles away, at (%i, %i)", async (x, y) => {
    const { w, banker } = await atSet();
    await standAt(banker, x, y);
    const id = await opened(banker);
    const player = await addPlayer(w);
    await standAt(player, x, y);
    expect(code(await bet(player, id))).toBe(201);
  });

  it.each([
    [2, 5],
    [14, 11],
    [5, 2],
    [8, 12],
  ])("refuses open and bet from 3 tiles away, at (%i, %i)", async (x, y) => {
    const { w, banker } = await atSet();
    await standAt(banker, x, y);
    expect(await open(banker)).toMatchObject({ ok: false, code: "too_far" });
    await standAt(banker, 3, 5);
    const id = await opened(banker);
    const player = await addPlayer(w);
    await standAt(player, x, y);
    expect(await bet(player, id)).toMatchObject({ ok: false, code: "too_far" });
  });
});
