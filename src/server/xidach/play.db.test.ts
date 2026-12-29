import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { allowedActions, evaluateHand, newDeck, type Card } from "@/lib/xidach/rules";
import { ROOM_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import type { RoundView } from "@/lib/xidach/view";
import { sendGift } from "@/server/points/gifts";
import { assertTestDb, testPool } from "@/test/db/fixtures";
import { balanceOf, standAt, type Fighter, type World } from "@/test/db/pet-battle";
import {
  addPlayer,
  age,
  bet,
  cancel,
  code,
  deal,
  dealDeck,
  draw,
  enlargeTable,
  lapse,
  opened,
  roundOf,
  stand,
  xidachLedger,
  xidachWorld,
} from "@/test/db/xidach";
import { readRoomXidach } from "./read";
import type { XidachResult } from "./rounds";
import { settleOwnXidachQuietly, settleXidachDue } from "./settle";
import { shuffledDeck } from "./shuffle";

// SIM-284: GAM-15 deal, draw, stand and settlement against a real database. Decks are fixed by mocking the shuffle
// module: no service takes a deck.

vi.mock("./shuffle", async (original) => {
  const real = await original<typeof import("./shuffle")>();
  return { shuffledDeck: vi.fn(real.shuffledDeck) };
});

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

const stack = (deck: Card[]) => vi.mocked(shuffledDeck).mockReturnValue(deck);

/** 17 each, no two the same card. */
const SEVENTEENS: Card[][] = [
  ["KS", "7S"],
  ["KD", "7D"],
  ["KC", "7C"],
  ["QS", "7H"],
  ["9S", "8S"],
  ["9D", "8D"],
];
const BANKER_18: Card[] = ["KH", "8H"];

/** A banker (200 cookies, bank 100) and `n` players (100 each) who bet. */
async function table(n: number, amount = 10) {
  const w = await xidachWorld(pool);
  const banker = await addPlayer(w, { balance: 200 });
  const id = await opened(banker);
  const players: Fighter[] = [];
  for (let i = 0; i < n; i++) {
    const p = await addPlayer(w);
    roundOf(await bet(p, id, amount));
    players.push(p);
  }
  return { w, banker, players, id };
}

type StoredHand = { id: string; cards: Card[]; result: string | null; amount: number };

type StoredRound = {
  status: string;
  deck: Card[];
  banker_cards: Card[];
  deadline_at: Date;
  dealt_at: Date;
  ended_at: Date | null;
};

async function stored(w: World, id: string) {
  const { rows } = await pool.query(
    "select status, deck, banker_cards, deadline_at, dealt_at, ended_at from xidach_rounds where org_id = $1 and id = $2",
    [w.orgId, id],
  );
  const { rows: hands } = await pool.query(
    `select id, member_id, seat, bet, cards, ended, result, amount from xidach_hands
     where org_id = $1 and round_id = $2 order by seat`,
    [w.orgId, id],
  );
  return {
    ...(rows[0] as StoredRound),
    hands: hands as StoredHand[],
    ledger: (await xidachLedger(w)).length,
  };
}

/** A refusal writes nothing. */
async function refused(w: World, id: string, act: () => Promise<XidachResult>, expected: object) {
  const before = await stored(w, id);
  expect(await act()).toMatchObject({ ok: false, ...expected });
  expect(await stored(w, id)).toEqual(before);
}

/** The returns of one round as `[member, amount, ref]`, and the sum of its rows. */
async function paid(w: World, id: string) {
  const s = await stored(w, id);
  const refs = [id, ...s.hands.map((h) => h.id)];
  const rows = (await xidachLedger(w)).filter((r) => refs.includes(r[3]));
  return {
    returns: rows.filter((r) => r[1] === "xidach_return").map((r) => [r[0], r[2], r[3]]),
    sum: rows.reduce((n, r) => n + r[2], 0),
  };
}

/** The rows of every ended round sum to 0, one return per ref and nobody is left in a round. */
async function settled(w: World, id: string) {
  const { sum, returns } = await paid(w, id);
  expect(sum).toBe(0);
  expect(new Set(returns.map((r) => r[2])).size).toBe(returns.length);
  const left = await pool.query("select 1 from xidach_participants where org_id = $1", [w.orgId]);
  expect(left.rowCount).toBe(0);
}

async function listen() {
  const listener = new pg.Client({ connectionString: inject("simapTestDbUrl") });
  await listener.connect();
  const signals: string[] = [];
  let marked = () => {};
  listener.on("notification", (n) => {
    if (n.payload === "marker") marked();
    else signals.push(n.payload!);
  });
  await listener.query(`listen ${ROOM_EVENTS_CHANNEL}`);
  return {
    /** The signals of this org since the last call. */
    async take(w: World): Promise<string[]> {
      const marker = new Promise<void>((resolve) => (marked = resolve));
      await pool.query("select pg_notify($1, 'marker')", [ROOM_EVENTS_CHANNEL]);
      await marker;
      return signals.splice(0).filter((s) => s.includes(w.orgId));
    },
    end: () => listener.end(),
  };
}

const CARD_TEXT = /(?<![A-Za-z0-9])(A|[2-9]|10|J|Q|K)[SHDC](?![A-Za-z0-9])/;

describe("deal (db)", () => {
  it("by the banker: no deck before, then 52 cards that never change", async () => {
    const { w, banker, players, id } = await table(2);
    expect((await stored(w, id)).deck).toBeNull();
    const r = await deal(banker, id);
    expect(code(r)).toBe(200);
    const round = roundOf(r);
    const s = await stored(w, id);
    if (round.status === "players") {
      expect(round.banker.cards).toHaveLength(2);
      expect(round.players.map((p) => [p.cards, p.cardCount])).toEqual([
        [null, 2],
        [null, 2],
      ]);
      expect(s.deadline_at.getTime() - s.dealt_at.getTime()).toBe(40_000);
    }
    expect([...s.deck].sort()).toEqual([...newDeck()].sort());

    expect(code(await deal(banker, id))).toBe(200);
    expect(await stored(w, id)).toEqual(s);
    for (const p of players) await stand(p, id);
    await draw(banker, id);
    expect((await stored(w, id)).deck).toEqual(s.deck);
  });

  it("at once at the sixth bet, whose answer has the own cards", async () => {
    stack(dealDeck(SEVENTEENS, BANKER_18));
    const { w, id } = await table(5, 8);
    const sixth = await addPlayer(w);
    const r = await bet(sixth, id, 8);
    expect(code(r)).toBe(201);
    const round = roundOf(r);
    expect(round).toMatchObject({ status: "players", you: "player", handEnded: false });
    expect(round.players[5]!.cards).toEqual(SEVENTEENS[5]);
    expect(round.players.slice(0, 5).map((p) => p.cards)).toEqual([null, null, null, null, null]);
    expect(round.banker.cards).toBeNull();
    expect((await stored(w, id)).status).toBe("players");
    expect(await balanceOf(sixth)).toBe(84);
  });

  it("a sixth bet against a banker's xì dách pays in the same request", async () => {
    stack(dealDeck(SEVENTEENS, ["AH", "KH"]));
    const { w, banker, id } = await table(5, 5);
    const sixth = await addPlayer(w);
    expect(roundOf(await bet(sixth, id, 5))).toMatchObject({ status: "finished" });
    await settled(w, id);
    expect(await balanceOf(banker)).toBe(260);
    expect(await balanceOf(sixth)).toBe(90);
  });

  it("at the betting deadline, by the next request", async () => {
    stack(dealDeck(SEVENTEENS.slice(0, 1), BANKER_18));
    const { w, id } = await table(1);
    await lapse(w, id);
    const deadline = (await stored(w, id)).deadline_at;
    await settleXidachDue(pool, w.scope);
    const s = await stored(w, id);
    expect(s).toMatchObject({ status: "players", dealt_at: deadline });
    expect(s.deadline_at.getTime() - deadline.getTime()).toBe(40_000);
  });

  it("no_bets, only the banker, and an overdue empty round is gone", async () => {
    const w = await xidachWorld(pool);
    const banker = await addPlayer(w, { balance: 200 });
    const id = await opened(banker);
    await refused(w, id, () => deal(banker, id), { status: 409, code: "no_bets" });
    const player = await addPlayer(w);
    await refused(w, id, () => deal(player, id), { status: 422, code: "not_allowed" });
    roundOf(await bet(player, id));
    await refused(w, id, () => deal(player, id), { status: 422, code: "not_allowed" });
    expect(await deal(banker, randomUUID())).toMatchObject({ status: 404, code: "not_found" });

    const other = await xidachWorld(pool);
    const lone = await addPlayer(other, { balance: 200 });
    const empty = await opened(lone);
    await lapse(other, empty);
    expect(await deal(lone, empty)).toMatchObject({ status: 409, code: "round_gone" });
    expect((await stored(other, empty)).status).toBe("cancelled");
    expect(await balanceOf(lone)).toBe(200);
  });

  it("against a parallel bet and a parallel cancel", async () => {
    for (let i = 0; i < 5; i++) {
      const { w, banker, id } = await table(1);
      const late = await addPlayer(w);
      const [d, b] = await Promise.all([deal(banker, id), bet(late, id)]);
      expect(code(d)).toBe(200);
      const s = await stored(w, id);
      expect(s.hands).toHaveLength(b.ok ? 2 : 1);
      if (!b.ok) expect(["round_started", "round_gone"]).toContain(code(b));
      for (const h of s.hands) expect(h.cards).toHaveLength(2);

      const second = await table(1);
      const [d2, c] = await Promise.all([
        deal(second.banker, second.id),
        cancel(second.banker, second.id),
      ]);
      expect(code(d2)).toBe(200);
      expect(code(c)).toBe("round_has_bets");
    }
  });
});

describe("phases (db)", () => {
  it.each([1, 6])("a full round with %i players", async (n) => {
    stack(dealDeck(SEVENTEENS.slice(0, n), BANKER_18));
    const { w, banker, players, id } = await table(n, 8);
    if (n < 6) roundOf(await deal(banker, id));
    for (const [i, p] of players.entries()) {
      const round = roundOf(await stand(p, id));
      expect(round.status).toBe(i === n - 1 ? "banker" : "players");
    }
    const s = await stored(w, id);
    expect(s.deadline_at.getTime() - Date.now()).toBeGreaterThan(25_000);
    expect(s.deadline_at.getTime() - Date.now()).toBeLessThanOrEqual(30_000);
    const done = roundOf(await stand(banker, id));
    expect(done.status).toBe("finished");
    expect(done.banker.amount).toBe(8 * n);
    expect(done.players.map((p) => [p.result, p.amount, p.cards])).toEqual(
      SEVENTEENS.slice(0, n).map((cards) => ["lose", -8, cards]),
    );
    await settled(w, id);
    expect(await balanceOf(banker)).toBe(200 + 8 * n);
    for (const p of players) expect(await balanceOf(p)).toBe(92);
    const actors = await pool.query(
      "select distinct actor from points_ledger where org_id = $1 and source = 'xidach_return'",
      [w.orgId],
    );
    expect(actors.rows).toEqual([{ actor: "system" }]);
  });

  it("every refusal writes nothing", async () => {
    stack(
      dealDeck(
        [
          ["2S", "3S"],
          ["AS", "KS"],
          ["KD", "7D"],
        ],
        ["9H", "7H"],
        ["2H", "2D", "2C"],
      ),
    );
    const { w, banker, players, id } = await table(3);
    const [low, special, third] = players as [Fighter, Fighter, Fighter];
    const stranger = await addPlayer(w);
    const grant = { ...low, caller: { ...low.caller, access: "super_admin" as const } };
    const notAllowed = { status: 422, code: "not_allowed" };
    const notTurn = { status: 409, code: "not_your_turn" };

    await refused(w, id, () => draw(low, id), notTurn);
    await refused(w, id, () => stand(low, id), notTurn);
    await refused(w, id, () => draw(banker, id), notTurn);
    await refused(w, id, () => stand(banker, id), notTurn);
    for (const act of [() => draw(stranger, id), () => stand(stranger, id)]) {
      await refused(w, id, act, notAllowed);
    }
    for (const act of [() => deal(grant, id), () => draw(grant, id), () => stand(grant, id)]) {
      await refused(w, id, act, notAllowed);
    }
    await refused(w, id, () => draw(low, randomUUID()), { status: 404, code: "not_found" });
    await refused(w, id, () => stand(low, randomUUID()), { status: 404, code: "not_found" });

    roundOf(await deal(banker, id));
    await refused(w, id, () => draw(banker, id), notTurn);
    await refused(w, id, () => stand(banker, id), notTurn);
    await refused(w, id, () => stand(low, id), { status: 422, code: "under_16" });
    await refused(w, id, () => draw(special, id), { status: 422, code: "cannot_draw" });
    roundOf(await stand(third, id));
    await refused(w, id, () => draw(third, id), { status: 409, code: "hand_ended" });
    for (const count of [2, 3, 4]) roundOf(await draw(low, id, count));
    await refused(w, id, () => draw(low, id, 5), { status: 422, code: "cannot_draw" });
    await refused(w, id, () => stand(stranger, id), notAllowed);

    roundOf(await stand(low, id));
    roundOf(await stand(special, id));
    await refused(w, id, () => draw(low, id, 5), { status: 409, code: "hand_ended" });
    roundOf(await stand(banker, id));
    await refused(w, id, () => draw(low, id, 5), { status: 409, code: "round_gone" });
    await refused(w, id, () => draw(banker, id), { status: 409, code: "round_gone" });

    const gone = await xidachWorld(pool);
    const lone = await addPlayer(gone, { balance: 200 });
    const cancelled = await opened(lone);
    roundOf(await cancel(lone, cancelled));
    for (const act of [
      () => deal(lone, cancelled),
      () => draw(lone, cancelled),
      () => stand(lone, cancelled),
    ]) {
      await refused(gone, cancelled, act, { status: 409, code: "round_gone" });
    }
  });

  it("another org's round is 404 for deal, draw and stand", async () => {
    const theirs = await table(1);
    const mine = await table(1);
    for (const act of [deal, draw, stand]) {
      await refused(theirs.w, theirs.id, () => act(mine.banker, theirs.id), {
        status: 404,
        code: "not_found",
      });
    }
  });

  it("an action after the deadline is judged on the resolved round, which stays", async () => {
    stack(
      dealDeck(
        [
          ["KS", "7S"],
          ["2S", "3S"],
        ],
        BANKER_18,
        ["KD"],
      ),
    );
    const { w, banker, players, id } = await table(2);
    roundOf(await deal(banker, id));
    await age(w, id, 41);
    // The hand already stood at 17 gets no card: the same count, but the hand has ended.
    expect(await draw(players[0]!, id)).toMatchObject({ status: 409, code: "hand_ended" });
    expect((await stored(w, id)).status).toBe("banker");
    // The other was played to 16 or more; an old count answers with the round.
    const seen = roundOf(await draw(players[1]!, id)).players[1]!;
    expect(seen.cards).toEqual((await stored(w, id)).hands[1].cards);
    expect(allowedActions(seen.cards!).stand).toBe(true);
    await age(w, id, 31);
    expect(roundOf(await stand(banker, id))).toMatchObject({ status: "finished" });
    await settled(w, id);
  });
});

describe("re-sends (db)", () => {
  it("a draw sent twice, in sequence and at once, gives one card; an older count none", async () => {
    for (let i = 0; i < 3; i++) {
      stack(dealDeck([["2S", "3S"]], BANKER_18, ["2H", "2D", "2C"]));
      const { w, banker, players, id } = await table(1);
      const player = players[0]!;
      roundOf(await deal(banker, id));
      expect(roundOf(await draw(player, id, 2)).players[0]!.cardCount).toBe(3);
      expect(roundOf(await draw(player, id, 2)).players[0]!.cardCount).toBe(3);
      const both = await Promise.all([draw(player, id, 3), draw(player, id, 3)]);
      expect(both.map(code)).toEqual([200, 200]);
      expect((await stored(w, id)).hands[0].cards).toEqual(["2S", "3S", "2H", "2D"]);
      expect(roundOf(await draw(player, id, 5)).players[0]!.cardCount).toBe(4);
      expect((await stored(w, id)).hands[0].cards).toHaveLength(4);
    }
  });

  it("stand and deal twice; the banker's stand after the finish", async () => {
    stack(dealDeck(SEVENTEENS.slice(0, 2), BANKER_18));
    const { w, banker, players, id } = await table(2);
    expect((await Promise.all([deal(banker, id), deal(banker, id)])).map(code)).toEqual([200, 200]);
    expect((await Promise.all([stand(players[0]!, id), stand(players[0]!, id)])).map(code)).toEqual(
      [200, 200],
    );
    roundOf(await stand(players[1]!, id));
    expect((await Promise.all([stand(banker, id), stand(banker, id)])).map(code)).toEqual([
      200, 200,
    ]);
    const s = await stored(w, id);
    expect(code(await stand(banker, id))).toBe(200);
    expect(code(await stand(players[0]!, id))).toBe(200);
    expect(code(await deal(banker, id))).toBe(200);
    expect(await stored(w, id)).toEqual(s);
    await settled(w, id);
  });
});

describe("results (db)", () => {
  async function play(hands: Card[][], banker: Card[], next: Card[] = [], draws = 0) {
    stack(dealDeck(hands, banker, next));
    const t = await table(hands.length);
    roundOf(await deal(t.banker, t.id));
    for (const p of t.players) await stand(p, t.id);
    for (let i = 0; i < draws; i++) roundOf(await draw(t.banker, t.id, 2 + i));
    roundOf(await stand(t.banker, t.id));
    return t;
  }

  it("win, lose and tie at 1 x and 2 x, with exact refs and amounts", async () => {
    const { w, banker, players, id } = await play(
      [
        ["KS", "9S"],
        ["KD", "7D"],
        ["KC", "8C"],
        ["AS", "JS"],
      ],
      BANKER_18,
    );
    const s = await stored(w, id);
    expect(s.hands.map((h) => [h.result, h.amount])).toEqual([
      ["win", 10],
      ["lose", -10],
      ["tie", 0],
      ["win", 20],
    ]);
    const [a, b, c, d] = players as [Fighter, Fighter, Fighter, Fighter];
    expect((await paid(w, id)).returns).toEqual(
      expect.arrayContaining([
        [a.id, 30, s.hands[0].id],
        [b.id, 10, s.hands[1].id],
        [c.id, 20, s.hands[2].id],
        [d.id, 40, s.hands[3].id],
        [banker.id, 80, id],
      ]),
    );
    expect((await paid(w, id)).returns).toHaveLength(5);
    await settled(w, id);
    expect(await Promise.all([banker, a, b, c, d].map(balanceOf))).toEqual([
      180, 110, 90, 100, 120,
    ]);
  });

  it("no row when nothing is left: a banker's ngũ linh takes 2 x", async () => {
    const { w, banker, players, id } = await play(
      SEVENTEENS.slice(0, 2),
      ["2H", "3H"],
      ["2D", "3D", "4H"],
      3,
    );
    expect(evaluateHand((await stored(w, id)).banker_cards).kind).toBe("ngu_linh");
    expect((await paid(w, id)).returns).toEqual([[banker.id, 140, id]]);
    await settled(w, id);
    expect(await Promise.all([banker, ...players].map(balanceOf))).toEqual([240, 80, 80]);
  });
});

describe("parallel settlement (db)", () => {
  async function atBanker() {
    stack(dealDeck(SEVENTEENS, BANKER_18));
    const t = await table(6, 8);
    for (const p of t.players) roundOf(await stand(p, t.id));
    return t;
  }

  it("stand, room read, own balance reads and the deadline at once: one return per ref", async () => {
    for (let i = 0; i < 3; i++) {
      const { w, banker, players, id } = await atBanker();
      if (i > 0) await age(w, id, 31);
      await Promise.all([
        stand(banker, id),
        stand(banker, id),
        settleXidachDue(pool, w.scope, "all"),
        settleXidachDue(pool, w.scope, { sub: players[0]!.sub }),
        settleXidachDue(pool, w.scope),
        readRoomXidach(pool, w.scope, players[1]!.caller, w.room, w.deps),
        ...players.map((p) => settleOwnXidachQuietly(pool, w.scope, p.sub)),
      ]);
      expect((await paid(w, id)).returns).toHaveLength(7);
      await settled(w, id);
      expect(await balanceOf(banker)).toBe(248);
      for (const p of players) expect(await balanceOf(p)).toBe(92);
    }
  });

  it("beside gifts between participants", async () => {
    const { w, banker, players, id } = await atBanker();
    const gift = (from: Fighter, to: Fighter) =>
      sendGift(
        pool,
        w.scope,
        { sub: from.sub, access: "member" },
        { requestId: randomUUID(), memberId: to.id, amount: 1, message: "hi" },
      );
    const rs = await Promise.all([
      gift(players[5]!, banker),
      gift(players[0]!, players[1]!),
      stand(banker, id),
      gift(banker, players[0]!),
      gift(players[1]!, players[0]!),
    ]);
    expect(rs.every((r) => r.ok)).toBe(true);
    await settled(w, id);
  });
});

describe("random rounds (db)", () => {
  it("30 rounds with real shuffles and random actions", async () => {
    let seed = 1;
    const rnd = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    for (let round = 0; round < 30; round++) {
      const n = 1 + rnd(6);
      const { w, banker, players, id } = await table(n, 1 + rnd(8));
      const members = [banker, ...players];
      if (n < 6) roundOf(await deal(banker, id));
      const view = async (f: Fighter): Promise<RoundView> => roundOf(await deal(f, id));
      for (let step = 0; step < 60 && (await stored(w, id)).status !== "finished"; step++) {
        const actor = rnd(members.length);
        const s = await stored(w, id);
        const count = actor === 0 ? s.banker_cards.length : s.hands[actor - 1].cards.length;
        if (rnd(3) === 0) await stand(members[actor]!, id);
        else await draw(members[actor]!, id, count);
        if (rnd(25) === 0) {
          await age(w, id, 41);
          await settleXidachDue(pool, w.scope);
        }
      }
      for (let i = 0; i < 2 && (await stored(w, id)).status !== "finished"; i++) {
        await age(w, id, 41);
        await settleXidachDue(pool, w.scope);
      }
      expect((await view(banker)).status).toBe("finished");
      const s = await stored(w, id);
      const dealt: Card[] = [...s.banker_cards, ...s.hands.flatMap((h) => h.cards)];
      expect(new Set(dealt).size).toBe(dealt.length);
      expect([...dealt].sort()).toEqual(s.deck.slice(0, dealt.length).sort());
      await settled(w, id);
      let total = 0;
      for (const [i, m] of members.entries()) {
        const net = i === 0 ? -s.hands.reduce((a, h) => a + h.amount, 0) : s.hands[i - 1].amount;
        expect(await balanceOf(m)).toBe((i === 0 ? 200 : 100) + net);
        total += net;
      }
      expect(total).toBe(0);
    }
  }, 120_000);
});

describe("signals (db)", () => {
  it("none for a stand that is not the last; one for a deal, a draw, a phase change and a finish", async () => {
    const listener = await listen();
    try {
      stack(dealDeck(SEVENTEENS, BANKER_18, ["2H"]));
      const { w, banker, players, id } = await table(5, 8);
      const sixth = await addPlayer(w);
      await listener.take(w);
      roundOf(await bet(sixth, id, 8));
      expect(await listener.take(w)).toHaveLength(1);
      roundOf(await stand(players[0]!, id));
      expect(await listener.take(w)).toEqual([]);
      roundOf(await draw(players[1]!, id));
      expect(await listener.take(w)).toHaveLength(1);
      // A re-send and a refusal send nothing.
      roundOf(await draw(players[1]!, id));
      await draw(players[0]!, id);
      expect(await listener.take(w)).toEqual([]);
      for (const p of players.slice(1)) roundOf(await stand(p, id));
      expect(await listener.take(w)).toEqual([]);
      roundOf(await stand(sixth, id));
      expect(await listener.take(w)).toHaveLength(1);
      roundOf(await stand(banker, id));
      expect(await listener.take(w)).toHaveLength(1);
      roundOf(await stand(banker, id));
      expect(await listener.take(w)).toEqual([]);
    } finally {
      await listener.end();
    }
  });
});

describe("nothing leaks (db)", () => {
  const spies = () =>
    (["log", "info", "warn", "error"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );

  it("signals, console and audit rows of a full round hold no card", async () => {
    const listener = await listen();
    const logs = spies();
    try {
      const { w, banker, players, id } = await table(3);
      roundOf(await deal(banker, id));
      for (const p of players) {
        await draw(p, id);
        await stand(p, id);
      }
      await age(w, id, 41);
      await settleXidachDue(pool, w.scope);
      await age(w, id, 31);
      await settleXidachDue(pool, w.scope);
      expect((await stored(w, id)).status).toBe("finished");
      const signals = await listener.take(w);
      expect(signals.length).toBeGreaterThan(1);
      const audit = await pool.query("select * from audit_log where org_id = $1", [w.orgId]);
      const text = [
        ...signals,
        JSON.stringify(logs.flatMap((s) => s.mock.calls)),
        JSON.stringify(audit.rows.map((r) => r.meta)),
      ].join("\n");
      expect(text).not.toMatch(CARD_TEXT);
    } finally {
      for (const s of logs) s.mockRestore();
      await listener.end();
    }
  });

  it("a hand that is not the deck's next card pays nobody and logs no card", async () => {
    stack(dealDeck(SEVENTEENS.slice(0, 1), BANKER_18));
    const { w, banker, players, id } = await table(1);
    roundOf(await deal(banker, id));
    await pool.query(
      "update xidach_hands set cards = cards || '{QH}'::text[] where org_id = $1 and round_id = $2",
      [w.orgId, id],
    );
    await age(w, id, 100);
    const before = await stored(w, id);
    const logs = spies();
    try {
      await settleXidachDue(pool, w.scope);
      const error = logs[3]!;
      expect(error.mock.calls.map((c) => JSON.parse(c[0] as string))).toEqual([
        { event: "xidach_settle_failed", code: "error", reason: "not_deck_order", roundId: id },
      ]);
      for (const act of [() => stand(players[0]!, id), () => draw(banker, id)]) {
        await expect(act()).rejects.toThrow("xidach: bad table (not_deck_order)");
      }
    } finally {
      for (const s of logs) s.mockRestore();
    }
    expect(await stored(w, id)).toEqual(before);
  });
});

/** Runs `fn` while another transaction holds a row `for update`. */
async function holding(table: "members" | "xidach_rounds", id: string, fn: () => Promise<void>) {
  const holder = new pg.Client({ connectionString: inject("simapTestDbUrl") });
  await holder.connect();
  try {
    await holder.query("begin");
    await holder.query(`select 1 from ${table} where id = $1 for update`, [id]);
    await fn();
  } finally {
    await holder.query("rollback");
    await holder.end();
  }
}

const UNAVAILABLE = { ok: false, status: 503, code: "unavailable" };

describe("locks (db)", () => {
  it("a member lock that is not had fails the deal before any shuffle: resolver, deal, sixth bet", async () => {
    const { w, banker, players, id } = await table(5, 8);
    const sixth = await addPlayer(w);
    const logs = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await holding("members", players[0]!.id, async () => {
        expect(await deal(banker, id)).toEqual(UNAVAILABLE);
        expect(await bet(sixth, id, 8)).toEqual(UNAVAILABLE);
        await lapse(w, id);
        await settleXidachDue(pool, w.scope);
        expect(logs.mock.calls.map((c) => JSON.parse(c[0] as string))).toEqual([
          { event: "xidach_settle_failed", code: "55P03", roundId: id },
        ]);
      });
    } finally {
      logs.mockRestore();
    }
    expect(shuffledDeck).not.toHaveBeenCalled();
    const s = await stored(w, id);
    expect(s).toMatchObject({ status: "betting", deck: null });
    expect(s.hands).toHaveLength(5);
    expect(await balanceOf(sixth)).toBe(100);
  });

  it("bet, deal, draw and stand give up on a held round with 503 and write nothing", async () => {
    const { w, banker, players, id } = await table(1);
    const late = await addPlayer(w);
    const before = await stored(w, id);
    await holding("xidach_rounds", id, async () => {
      const rs = await Promise.all([
        bet(late, id),
        deal(banker, id),
        draw(players[0]!, id),
        stand(players[0]!, id),
      ]);
      expect(rs).toEqual([UNAVAILABLE, UNAVAILABLE, UNAVAILABLE, UNAVAILABLE]);
    });
    expect(await stored(w, id)).toEqual(before);
    expect(code(await deal(banker, id))).toBe(200);
  });
});

describe("holds and returns (db)", () => {
  it("a hand without its hold pays nobody; the round stays and no card is logged", async () => {
    stack(dealDeck(SEVENTEENS.slice(0, 2), BANKER_18));
    const { w, banker, players, id } = await table(1);
    const unpaid = await addPlayer(w);
    await pool.query(
      `insert into xidach_hands (org_id, round_id, member_id, seat, bet, request_id)
       values ($1, $2, $3, 2, 10, gen_random_uuid())`,
      [w.orgId, id, unpaid.id],
    );
    roundOf(await deal(banker, id));
    for (const p of [...players, unpaid]) roundOf(await stand(p, id));
    const before = await stored(w, id);
    const logs = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(stand(banker, id)).rejects.toThrow("xidach: holds and returns do not match");
      await age(w, id, 31);
      await settleXidachDue(pool, w.scope);
      expect(logs.mock.calls.map((c) => JSON.parse(c[0] as string))).toEqual([
        { event: "xidach_settle_failed", code: "error", reason: "holds_mismatch", roundId: id },
      ]);
      expect(JSON.stringify(logs.mock.calls)).not.toMatch(CARD_TEXT);
    } finally {
      logs.mockRestore();
    }
    const after = await stored(w, id);
    expect(after).toMatchObject({ status: "banker", ledger: before.ledger });
    expect(after.hands).toEqual(before.hands);
    expect((await paid(w, id)).returns).toEqual([]);
  });
});

describe("a full round at the 7 x 5 set (SIM-302, db)", () => {
  it("opened, bet on, dealt, played and revealed from 2 tiles away", async () => {
    stack(dealDeck(SEVENTEENS.slice(0, 2), BANKER_18));
    const w = await xidachWorld(pool);
    await enlargeTable(w);
    const banker = await addPlayer(w, { balance: 200 });
    await standAt(banker, 3, 3);
    const id = await opened(banker);
    const players: Fighter[] = [];
    for (let i = 0; i < 2; i++) {
      const p = await addPlayer(w);
      await standAt(p, 13, 11);
      roundOf(await bet(p, id, 10));
      players.push(p);
    }
    expect(roundOf(await deal(banker, id)).status).toBe("players");
    for (const p of players) roundOf(await stand(p, id));
    const revealed = roundOf(await stand(banker, id));
    expect(revealed.status).toBe("finished");
    expect(revealed.banker.cards).toEqual(BANKER_18);
    expect(revealed.players.map((p) => p.result)).toEqual(["lose", "lose"]);
    expect(await readRoomXidach(pool, w.scope, banker.caller, w.room, w.deps)).toMatchObject({
      ok: true,
      value: { hasTable: true, round: { id, status: "finished" } },
    });
    await settled(w, id);
    expect(await balanceOf(banker)).toBe(220);
    expect(await balanceOf(players[0]!)).toBe(90);
  });

  it("after a swap that puts the table out of reach, a player still draws and stands; a new bet is refused", async () => {
    stack(dealDeck(SEVENTEENS.slice(0, 2), BANKER_18, ["2S"]));
    const { w, banker, players, id } = await table(2);
    await enlargeTable(w, 20, 20);
    const late = await addPlayer(w);
    await refused(w, id, () => bet(late, id), { code: "too_far" });
    roundOf(await deal(banker, id));
    expect(code(await draw(players[0]!, id))).toBe(200);
    expect(code(await stand(players[0]!, id))).toBe(200);
    expect(code(await stand(players[1]!, id))).toBe(200);
  });
});
