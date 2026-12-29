import { describe, expect, it } from "vitest";
import type { Card } from "./rules";
import { roundViewFor, type RoundRecord } from "./view";

const NOW = Date.UTC(2026, 11, 29);
const BANK = 987_654;
const hand = (memberId: string, name: string, seat: number, bet: number) => ({
  memberId,
  name,
  seat,
  bet,
  cardCount: 0,
  cards: null,
  ended: null,
  result: null,
  amount: null,
});
const record = (o: Partial<RoundRecord> = {}): RoundRecord => ({
  id: "r",
  roomId: "room",
  status: "betting",
  minBet: 1,
  maxBet: 50,
  bank: BANK,
  betTotal: 77,
  deadlineAt: NOW + 30_000,
  endedAt: null,
  banker: { memberId: "b", name: "Banker", cardCount: 0, cards: null },
  hands: [hand("p1", "One", 1, 33), hand("p2", "Two", 2, 44)],
  ...o,
});

const TOP = [
  "banker",
  "deadlineAt",
  "id",
  "maxBet",
  "minBet",
  "players",
  "roomId",
  "status",
  "you",
];
const BANKER = ["cardCount", "cards", "memberId", "name"];
const PLAYER = ["cardCount", "cards", "memberId", "name", "seat"];
const keys = (o: object) => Object.keys(o).sort();
const plus = (base: string[], ...more: string[]) => [...base, ...more].sort();

describe("roundViewFor", () => {
  it("the banker sees the bank and every bet", () => {
    const v = roundViewFor("b", record(), NOW);
    expect(v.you).toBe("banker");
    expect(keys(v)).toEqual(TOP);
    expect(keys(v.banker)).toEqual(plus(BANKER, "bank"));
    expect(v.banker.bank).toBe(BANK);
    for (const p of v.players) expect(keys(p)).toEqual(plus(PLAYER, "bet"));
    expect(v.players.map((p) => p.bet)).toEqual([33, 44]);
    expect([v.banker.cards, v.banker.cardCount]).toEqual([null, 0]);
    expect(v.deadlineAt).toBe(new Date(NOW + 30_000).toISOString());
  });

  it("a player sees only their own bet and no bank", () => {
    const v = roundViewFor("p2", record(), NOW);
    expect(v.you).toBe("player");
    expect(keys(v)).toEqual(TOP);
    expect(keys(v.banker)).toEqual(BANKER);
    expect(keys(v.players[0]!)).toEqual(PLAYER);
    expect(keys(v.players[1]!)).toEqual(plus(PLAYER, "bet"));
    expect(JSON.stringify(v)).not.toContain(String(BANK));
    expect(JSON.stringify(v)).not.toContain("33");
  });

  it("a spectator (any tier: Admins and Managers too) sees neither, only the highest bet that fits", () => {
    const v = roundViewFor("admin-or-manager", record(), NOW, true);
    expect(v.you).toBe("spectator");
    expect(keys(v)).toEqual(plus(TOP, "betCap"));
    expect(v.betCap).toBe(50);
    // Only when the read found that this member may bet (D260).
    expect("betCap" in roundViewFor("s", record(), NOW)).toBe(false);
    expect(keys(v.banker)).toEqual(BANKER);
    for (const p of v.players) expect(keys(p)).toEqual(PLAYER);
    const text = JSON.stringify(v);
    for (const secret of [BANK, 33, 44, 77]) expect(text).not.toContain(String(secret));
  });

  it("a grant account sees neither and has no betCap", () => {
    const v = roundViewFor(null, record(), NOW, true);
    expect(v.you).toBe("spectator");
    expect(keys(v)).toEqual(TOP);
    expect(keys(v.banker)).toEqual(BANKER);
    for (const p of v.players) expect(keys(p)).toEqual(PLAYER);
  });

  it("no betCap after the deadline or outside betting", () => {
    expect(roundViewFor("s", record({ deadlineAt: NOW }), NOW, true).betCap).toBeUndefined();
    for (const status of ["players", "banker", "finished", "cancelled"] as const) {
      expect("betCap" in roundViewFor("s", record({ status }), NOW, true)).toBe(false);
    }
    expect(roundViewFor("s", record({ deadlineAt: null }), NOW).deadlineAt).toBeNull();
  });
});

// Every card of the table is in the record: the filter alone must hide what the viewer may not see.
const BANKER_CARDS: Card[] = ["KS", "QH"];
const ONE: Card[] = ["9D", "8C", "2S"];
const TWO: Card[] = ["7H", "6D"];
const RUNNING_ENDED = [true, false];
const dealt = (o: Partial<RoundRecord> = {}): RoundRecord =>
  record({
    status: "players",
    betTotal: 77,
    banker: { memberId: "b", name: "Banker", cardCount: 2, cards: BANKER_CARDS },
    hands: [ONE, TWO].map((cards, i) => ({
      ...record().hands[i]!,
      cardCount: cards.length,
      cards,
      ended: RUNNING_ENDED[i]!,
      result: null,
      amount: null,
    })),
    ...o,
  });
const ALL = [...BANKER_CARDS, ...ONE, ...TWO];
const shown = (v: object) => ALL.filter((card) => JSON.stringify(v).includes(`"${card}"`)).sort();
const VIEWERS = ["b", "p1", "p2", "s", null] as const;

describe("roundViewFor, dealt", () => {
  it.each(["players", "banker"] as const)(
    "%s: own cards and only counts for the rest",
    (status) => {
      const own = { b: BANKER_CARDS, p1: ONE, p2: TWO, s: [] as Card[], null: [] as Card[] };
      for (const viewer of VIEWERS) {
        const v = roundViewFor(viewer, dealt({ status }), NOW, true);
        expect(shown(v), String(viewer)).toEqual([...own[`${viewer}`]].sort());
        const player = viewer === "p1" || viewer === "p2";
        expect(keys(v), String(viewer)).toEqual(player ? plus(TOP, "handEnded") : TOP);
        expect(keys(v.banker)).toEqual(viewer === "b" ? plus(BANKER, "bank") : BANKER);
        expect(v.banker.cardCount).toBe(2);
        expect(v.players.map((p) => p.cardCount)).toEqual([3, 2]);
        for (const p of v.players) {
          const sees = viewer === "b" || viewer === p.memberId;
          expect(keys(p)).toEqual(sees ? plus(PLAYER, "bet") : PLAYER);
        }
      }
    },
  );

  it("handEnded is about the caller only", () => {
    expect(roundViewFor("p1", dealt(), NOW).handEnded).toBe(true);
    expect(roundViewFor("p2", dealt(), NOW).handEnded).toBe(false);
  });

  it("finished: every hand and result; amounts for their player and the banker; the reveal's end", () => {
    const finished = dealt({
      status: "finished",
      deadlineAt: null,
      endedAt: NOW,
      hands: dealt().hands.map((h, i) => ({
        ...h,
        ended: true,
        result: i === 0 ? "lose" : "win",
        amount: i === 0 ? -66 : 44,
      })),
    });
    for (const viewer of VIEWERS) {
      const v = roundViewFor(viewer, finished, NOW, true);
      expect(shown(v)).toEqual([...ALL].sort());
      expect(v.deadlineAt).toBe(new Date(NOW + 10_000).toISOString());
      expect(keys(v)).toEqual(TOP);
      expect(v.players.map((p) => p.result)).toEqual(["lose", "win"]);
      expect(keys(v.banker)).toEqual(viewer === "b" ? plus(BANKER, "amount", "bank") : BANKER);
      for (const p of v.players) {
        const sees = viewer === "b" || viewer === p.memberId;
        expect(keys(p)).toEqual(
          sees ? plus(PLAYER, "amount", "bet", "result") : plus(PLAYER, "result"),
        );
      }
    }
    expect(roundViewFor("b", finished, NOW).banker.amount).toBe(22);
    expect(roundViewFor("p1", finished, NOW).players[0]!.amount).toBe(-66);
  });
});
