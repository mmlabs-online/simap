import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newDeck } from "@/lib/xidach/rules";
import {
  addMember,
  addRoom,
  assertTestDb,
  newOrg,
  testPool,
  waitForLockWait,
} from "@/test/db/fixtures";

// SIM-280: the xì dách schema (GAM-13, GAM-15, GAM-17).

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

type Q = Pick<pg.Pool, "query">;
type PgError = { code?: string; constraint?: string };

async function expectRefused(p: Promise<unknown>, code: string, constraint: string) {
  const e = await p.then(
    () => null,
    (err) => err as PgError,
  );
  expect(e, "statement was accepted").not.toBeNull();
  expect([e!.code, e!.constraint]).toEqual([code, constraint]);
}

/** One org with eight members and three rooms. */
async function setup() {
  const { orgId } = newOrg();
  const members: string[] = [];
  for (let i = 0; i < 8; i++) members.push(await addMember(pool, orgId));
  const rooms = [
    await addRoom(pool, orgId, "R1"),
    await addRoom(pool, orgId, "R2"),
    await addRoom(pool, orgId, "R3"),
  ] as const;
  return { orgId, members, rooms };
}

async function insertRow(table: string, row: Record<string, unknown>, q: Q = pool) {
  const cols = Object.keys(row);
  return q.query(
    `insert into ${table} (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")})`,
    Object.values(row),
  );
}

async function update(table: string, id: string, set: Record<string, unknown>, q: Q = pool) {
  const cols = Object.keys(set);
  return q.query(
    `update ${table} set ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")} where id = $1`,
    [id, ...Object.values(set)],
  );
}

/** Inserts a round in `betting` (unless overridden) and returns its id. */
async function open(
  orgId: string,
  roomId: string,
  bankerId: string,
  extra: Record<string, unknown> = {},
  q: Q = pool,
): Promise<string> {
  const id = randomUUID();
  await insertRow(
    "xidach_rounds",
    {
      id,
      org_id: orgId,
      room_id: roomId,
      banker_id: bankerId,
      min_bet: 10,
      max_bet: 50,
      bank: 200,
      deadline_at: new Date(),
      request_id: randomUUID(),
      ...extra,
    },
    q,
  );
  return id;
}

/** Inserts a hand and returns its id. */
async function bet(
  orgId: string,
  roundId: string,
  memberId: string,
  extra: Record<string, unknown> = {},
  q: Q = pool,
): Promise<string> {
  const id = randomUUID();
  await insertRow(
    "xidach_hands",
    {
      id,
      org_id: orgId,
      round_id: roundId,
      member_id: memberId,
      seat: 1,
      bet: 10,
      request_id: randomUUID(),
      ...extra,
    },
    q,
  );
  return id;
}

const DECK = newDeck() as string[];

const dealt = () => ({
  status: "players",
  deck: DECK,
  dealt_at: new Date(),
  banker_cards: DECK.slice(0, 2),
});
const ended = () => ({ ended_at: new Date(), deadline_at: null });

const deal = (id: string, q: Q = pool) => update("xidach_rounds", id, dealt(), q);
const cancel = (id: string, q: Q = pool) =>
  update("xidach_rounds", id, { status: "cancelled", ...ended() }, q);
const finish = (id: string, q: Q = pool) =>
  update("xidach_rounds", id, { status: "finished", ...ended() }, q);

const participants = async (orgId: string) =>
  (await pool.query("select member_id from xidach_participants where org_id = $1", [orgId])).rows
    .map((r) => r.member_id as string)
    .sort();

const ROOM_KEY = "xidach_rounds_org_room_live_key";
const MEMBER_KEY = "xidach_participants_pkey";
const BANK = "xidach_rounds_bet_total_check";
const CLOSED = "xidach_hands_round_open";

describe("one live round per room (db)", () => {
  it("one live round per room", async () => {
    const s = await setup();
    const [m1, m2, m3, m4] = s.members;
    const [r1, r2] = s.rooms;
    const first = await open(s.orgId, r1, m1!);
    await expectRefused(open(s.orgId, r1, m2!), "23505", ROOM_KEY);
    await open(s.orgId, r2, m2!);
    const other = await setup();
    await open(other.orgId, r1, other.members[0]!);
    await bet(s.orgId, first, m3!);
    await deal(first);
    await expectRefused(open(s.orgId, r1, m4!), "23505", ROOM_KEY);
    await update("xidach_rounds", first, { status: "banker" });
    await expectRefused(open(s.orgId, r1, m4!), "23505", ROOM_KEY);
    await finish(first);
    const next = await open(s.orgId, r1, m4!);
    await cancel(next);
    await open(s.orgId, r1, m1!);
  });
});

describe("one live round per member (db)", () => {
  it("one live round per member: all four role crossings", async () => {
    const s = await setup();
    const [banker, player, other, third] = s.members as [string, string, string, string];
    const [r1, r2, r3] = s.rooms;
    const first = await open(s.orgId, r1, banker);
    await expectRefused(bet(s.orgId, first, banker), "23505", MEMBER_KEY);
    await bet(s.orgId, first, player);
    expect(await participants(s.orgId)).toEqual([banker, player].sort());
    const second = await open(s.orgId, r2, other);
    for (const busy of [banker, player]) {
      await expectRefused(open(s.orgId, r3, busy), "23505", MEMBER_KEY);
      await expectRefused(bet(s.orgId, second, busy), "23505", MEMBER_KEY);
    }
    await deal(first);
    await finish(first);
    expect(await participants(s.orgId)).toEqual([other]);
    await bet(s.orgId, second, banker);
    await open(s.orgId, r3, player);
    await deal(second);
    await finish(second);
    expect(await participants(s.orgId)).toEqual([player]);
    await open(s.orgId, r1, third);
  });

  /** `second` waits on `first`'s uncommitted row and is refused once `first` commits. */
  async function race(
    first: (q: Q) => Promise<unknown>,
    second: (q: Q) => Promise<unknown>,
    refusal: [string, string],
  ) {
    const c1 = await pool.connect();
    const c2 = await pool.connect();
    try {
      await c1.query("begin");
      await c2.query("begin");
      await first(c1);
      const p = second(c2).then(
        () => null,
        (e) => e as PgError,
      );
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      await c1.query("commit");
      const err = await p;
      expect([err?.code, err?.constraint]).toEqual(refusal);
      await c2.query("rollback");
    } finally {
      c1.release();
      c2.release();
    }
  }

  it("parallel transactions", async () => {
    const s = await setup();
    const [m1, m2, m3] = s.members as [string, string, string];
    const [r1, r2, r3] = s.rooms;
    await race(
      (q) => open(s.orgId, r1, m1, {}, q),
      (q) => open(s.orgId, r2, m1, {}, q),
      ["23505", MEMBER_KEY],
    );

    const other = await open(s.orgId, r2, m2);
    await race(
      (q) => open(s.orgId, r3, m3, {}, q),
      (q) => bet(s.orgId, other, m3, {}, q),
      ["23505", MEMBER_KEY],
    );

    const t = await setup();
    const [banker, a, b] = t.members as [string, string, string];
    // Bank 100 covers one bet of 50.
    const small = await open(t.orgId, t.rooms[0], banker, { bank: 100 });
    await race(
      (q) => bet(t.orgId, small, a, { bet: 50 }, q),
      (q) => bet(t.orgId, small, b, { seat: 2 }, q),
      ["23514", BANK],
    );

    const cancelled = await open(t.orgId, t.rooms[1], b);
    await race(
      (q) => cancel(cancelled, q),
      (q) => bet(t.orgId, cancelled, t.members[3]!, {}, q),
      ["55000", CLOSED],
    );
  });
});

describe("xidach_hands bets (db)", () => {
  it("bets", async () => {
    const s = await setup();
    const [banker, ...players] = s.members as string[];
    const [r1, r2] = s.rooms;
    const id = await open(s.orgId, r1, banker!, { bank: 1000 });
    for (const amount of [9, 51]) {
      await expectRefused(bet(s.orgId, id, players[0]!, { bet: amount }), "55000", CLOSED);
    }
    for (const seat of [0, 7]) {
      await expectRefused(
        bet(s.orgId, id, players[0]!, { seat }),
        "23514",
        "xidach_hands_seat_check",
      );
    }
    await expectRefused(
      bet(s.orgId, id, players[0]!, { cards: DECK.slice(0, 2) }),
      "55000",
      CLOSED,
    );
    for (let i = 0; i < 6; i++) {
      await bet(s.orgId, id, players[i]!, { seat: i + 1, bet: 10 + i });
    }
    const total = await pool.query("select bet_total from xidach_rounds where id = $1", [id]);
    expect(total.rows[0].bet_total).toBe(75);
    await expectRefused(
      bet(s.orgId, id, players[6]!, { seat: 6 }),
      "23505",
      "xidach_hands_round_seat_key",
    );
    await expectRefused(
      bet(s.orgId, id, players[6]!, { seat: 7 }),
      "23514",
      "xidach_hands_seat_check",
    );
    await expectRefused(
      bet(s.orgId, id, players[0]!, { seat: 2 }),
      "23505",
      "xidach_hands_round_seat_key",
    );
    await cancel(await open(s.orgId, r2, players[6]!));
    const two = await open(s.orgId, r2, players[6]!);
    const t = await setup();
    const one = await open(t.orgId, t.rooms[0], t.members[0]!);
    await bet(t.orgId, one, t.members[1]!);
    await expectRefused(
      bet(t.orgId, one, t.members[1]!, { seat: 2 }),
      "23505",
      "xidach_hands_round_member_key",
    );
    await deal(one);
    await expectRefused(bet(t.orgId, one, t.members[2]!, { seat: 2 }), "55000", CLOSED);
    await finish(one);
    await expectRefused(bet(t.orgId, one, t.members[2]!, { seat: 2 }), "55000", CLOSED);
    await cancel(two);
    await expectRefused(bet(s.orgId, two, players[6]!), "55000", CLOSED);
  });
});

describe("xidach_rounds checks (db)", () => {
  it("terms and number size", async () => {
    const s = await setup();
    const [r1] = s.rooms;
    const bad = (extra: Record<string, unknown>, constraint: string) =>
      expectRefused(open(s.orgId, r1, s.members[0]!, extra), "23514", constraint);
    await bad({ min_bet: 0 }, "xidach_rounds_range_check");
    await bad({ min_bet: 20, max_bet: 19 }, "xidach_rounds_range_check");
    await bad({ bank: 1_000_000_001 }, "xidach_rounds_bank_check");
    await bad({ max_bet: 101, bank: 201 }, "xidach_rounds_bank_check");
    await open(s.orgId, r1, s.members[0]!, { max_bet: 500_000_000, bank: 1_000_000_000 });
  });

  it("only a bet changes bet_total", async () => {
    const s = await setup();
    const [r1, r2] = s.rooms;
    const fixed = "xidach_rounds_fixed";
    await expectRefused(open(s.orgId, r1, s.members[0]!, { bet_total: 10 }), "55000", fixed);
    const id = await open(s.orgId, r1, s.members[0]!);
    await bet(s.orgId, id, s.members[1]!);
    for (const bet_total of [0, 5, 20]) {
      await expectRefused(update("xidach_rounds", id, { bet_total }), "55000", fixed);
    }
    await expectRefused(
      update("xidach_rounds", id, { status: "cancelled", bet_total: 0, ...ended() }),
      "55000",
      fixed,
    );
    const { rows } = await pool.query("select status, bet_total from xidach_rounds where id = $1", [
      id,
    ]);
    expect(rows[0]).toEqual({ status: "betting", bet_total: 10 });
    // A second round, to show the hands trigger still writes it.
    const other = await open(s.orgId, r2, s.members[2]!);
    await bet(s.orgId, other, s.members[3]!, { bet: 50 });
  });

  it("card arrays: one-dimensional, from index 1, no card twice in a hand", async () => {
    const s = await setup();
    const id = await open(s.orgId, s.rooms[0], s.members[0]!);
    const hand = await bet(s.orgId, id, s.members[1]!);
    const shifted = (cards: string[]) => `[0:${cards.length - 1}]={${cards.join(",")}}`;
    const two = DECK.slice(2, 4);
    const refused = (set: Record<string, unknown>, constraint: string) =>
      expectRefused(update("xidach_rounds", id, { ...dealt(), ...set }), "23514", constraint);
    const bankerCards = "xidach_rounds_banker_cards_check";
    await refused({ banker_cards: shifted(DECK.slice(0, 2)) }, bankerCards);
    await refused({ banker_cards: ["AS", "AS"] }, bankerCards);
    await refused({ banker_cards: ["AS", "2S", "3S", "4S", "AS"] }, bankerCards);
    await refused({ banker_cards: [DECK.slice(0, 2), DECK.slice(2, 4)] }, bankerCards);
    await refused({ deck: shifted(DECK) }, "xidach_rounds_deck_check");
    await deal(id);
    for (const cards of [
      shifted(two),
      ["5S", "5S"],
      ["5S", "6S", "7S", "8S", "5S"],
      [two, DECK.slice(4, 6)],
    ]) {
      await expectRefused(
        update("xidach_hands", hand, { cards }),
        "23514",
        "xidach_hands_cards_check",
      );
    }
    await update("xidach_hands", hand, { cards: DECK.slice(2, 7) });
  });

  it("deck", async () => {
    const s = await setup();
    const [r1] = s.rooms;
    const id = await open(s.orgId, r1, s.members[0]!);
    await bet(s.orgId, id, s.members[1]!);
    const bad = (deck: unknown[]) =>
      expectRefused(
        update("xidach_rounds", id, { ...dealt(), deck }),
        "23514",
        "xidach_rounds_deck_check",
      );
    const keep = DECK.slice(0, 51);
    await bad(keep);
    await bad([...keep, DECK[0]]);
    await bad([...keep, "1S"]);
    await bad([...keep, null]);
    await bad([DECK.slice(0, 26), DECK.slice(26)]);
    await deal(id);
    const fixed = "xidach_rounds_fixed";
    await expectRefused(update("xidach_rounds", id, { deck: [...DECK].reverse() }), "55000", fixed);
    // Checks run before the after-row trigger.
    await expectRefused(
      update("xidach_rounds", id, { deck: null }),
      "23514",
      "xidach_rounds_state_check",
    );
    // Banker cards only grow; the terms never change.
    await update("xidach_rounds", id, { banker_cards: DECK.slice(0, 3) });
    for (const set of [
      { banker_cards: DECK.slice(0, 2) },
      { banker_cards: DECK.slice(1, 4) },
      { bank: 300 },
      { max_bet: 60 },
      { banker_id: s.members[2] },
      { room_id: randomUUID() },
      { request_id: randomUUID() },
    ]) {
      await expectRefused(update("xidach_rounds", id, set), "55000", fixed);
    }
    await finish(id);
    await expectRefused(update("xidach_rounds", id, { ended_at: new Date() }), "55000", fixed);
  });

  it("state and live checks", async () => {
    const s = await setup();
    const [r1] = s.rooms;
    const id = await open(s.orgId, r1, s.members[0]!);
    const bad = (set: Record<string, unknown>, constraint: string) =>
      expectRefused(update("xidach_rounds", id, set), "23514", constraint);
    const state = "xidach_rounds_state_check";
    const live = "xidach_rounds_live_check";
    await bad({ status: "open", ...ended() }, state);
    await bad(dealt(), state); // no bets
    await bet(s.orgId, id, s.members[1]!);
    await bad({ status: "players" }, state);
    await bad({ ...dealt(), deck: null }, state);
    await bad({ ...dealt(), dealt_at: null }, state);
    await bad({ ...dealt(), banker_cards: [] }, state);
    await bad({ ...dealt(), banker_cards: DECK.slice(0, 1) }, state);
    await bad({ ...dealt(), banker_cards: ["AS", "1S"] }, state);
    await bad({ status: "cancelled", ...ended() }, state); // has bets
    await bad({ ended_at: new Date() }, live);
    await bad({ deadline_at: null }, live);
    await bad({ ...dealt(), status: "finished" }, live);
    await bad({ ...dealt(), status: "finished", ...ended(), deadline_at: new Date() }, live);
  });

  it("request ids", async () => {
    const s = await setup();
    const [banker, player, other] = s.members as [string, string, string];
    const [r1, r2] = s.rooms;
    const request_id = randomUUID();
    const first = await open(s.orgId, r1, banker, { request_id });
    await cancel(first);
    await expectRefused(
      open(s.orgId, r1, banker, { request_id }),
      "23505",
      "xidach_rounds_request_key",
    );
    const second = await open(s.orgId, r1, other, { request_id });
    await bet(s.orgId, second, player, { request_id });
    await deal(second);
    await finish(second);
    const third = await open(s.orgId, r2, other);
    await expectRefused(
      bet(s.orgId, third, player, { request_id }),
      "23505",
      "xidach_hands_request_key",
    );
    await bet(s.orgId, third, banker, { request_id });
  });
});

describe("xidach_hands cards and results (db)", () => {
  it("hands: cards and results", async () => {
    const s = await setup();
    const [banker, a, b, c] = s.members as [string, string, string, string];
    const round = await open(s.orgId, s.rooms[0], banker);
    const hand = await bet(s.orgId, round, a);
    const lost = await bet(s.orgId, round, b, { seat: 2 });
    const tied = await bet(s.orgId, round, c, { seat: 3 });
    await deal(round);
    const set = (v: Record<string, unknown>, id = hand) => update("xidach_hands", id, v);
    const refusedCheck = (v: Record<string, unknown>, constraint: string) =>
      expectRefused(set(v), "23514", constraint);
    const fixed = (v: Record<string, unknown>) =>
      expectRefused(set(v), "55000", "xidach_hands_fixed");
    const cards = "xidach_hands_cards_check";
    await refusedCheck({ cards: DECK.slice(2, 3) }, cards);
    await refusedCheck({ cards: DECK.slice(2, 8) }, cards);
    await refusedCheck({ cards: ["AS", "1S"] }, cards);
    await set({ cards: DECK.slice(2, 4) });
    await set({ cards: DECK.slice(2, 5) });
    await fixed({ cards: DECK.slice(3, 6) });
    await fixed({ cards: DECK.slice(2, 4) });
    await fixed({ bet: 20 });
    await fixed({ seat: 4 });
    await set({ ended: true });
    await fixed({ cards: DECK.slice(2, 6) });
    await fixed({ ended: false });
    const result = "xidach_hands_result_check";
    for (const v of [
      { result: "win", amount: -10 },
      { result: "win", amount: 30 },
      { result: "lose", amount: 10 },
      { result: "lose", amount: -30 },
      { result: "tie", amount: 10 },
      { result: "draw", amount: 0 },
      { result: "win" },
      { amount: 10 },
    ]) {
      await refusedCheck(v, result);
    }
    await set({ result: "win", amount: 20 });
    await fixed({ amount: 10 });
    await fixed({ result: null, amount: null });
    await set({ result: "lose", amount: -10 }, lost);
    await set({ result: "tie", amount: 0 }, tied);
    for (const amount of [10, -20]) {
      const t = await setup();
      const r = await open(t.orgId, t.rooms[0], t.members[0]!);
      const h = await bet(t.orgId, r, t.members[1]!);
      await set({ result: amount > 0 ? "win" : "lose", amount }, h);
    }
  });
});

describe("xidach_settings (db)", () => {
  it("settings", async () => {
    const { orgId } = newOrg();
    const { rows } = await pool.query(
      "insert into xidach_settings (org_id) values ($1) returning enabled, updated_by",
      [orgId],
    );
    expect(rows[0]).toEqual({ enabled: false, updated_by: null });
  });
});

describe("xidach org scope and rooms (db)", () => {
  it("org scope", async () => {
    const s = await setup();
    const o = await setup();
    const r1 = s.rooms[0];
    await expectRefused(open(s.orgId, r1, o.members[0]!), "23503", "xidach_rounds_banker_fkey");
    const own = await open(s.orgId, r1, s.members[0]!);
    await expectRefused(bet(s.orgId, own, o.members[1]!), "23503", "xidach_hands_member_fkey");
    const foreign = await open(o.orgId, o.rooms[0], o.members[0]!);
    await expectRefused(bet(s.orgId, foreign, s.members[1]!), "23503", "xidach_hands_round_fkey");
  });

  it("a deleted room keeps the round", async () => {
    const s = await setup();
    const r1 = s.rooms[0];
    const id = await open(s.orgId, r1, s.members[0]!);
    await pool.query("delete from rooms where id = $1", [r1]);
    const { rows } = await pool.query("select room_id from xidach_rounds where id = $1", [id]);
    expect(rows).toEqual([{ room_id: r1 }]);
  });
});
