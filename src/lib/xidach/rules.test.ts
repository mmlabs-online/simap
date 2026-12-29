import { describe, expect, it } from "vitest";
import {
  allowedActions,
  type Card,
  cardRank,
  cardSuit,
  compareHands,
  deal,
  drawCard,
  evaluateHand,
  type HandKind,
  isCard,
  MAX_PLAYERS,
  newDeck,
  playTimeout,
  RANKS,
  settle,
} from "@/lib/xidach/rules";

/** "A 10 5" -> cards, suits assigned by position. */
const hand = (ranks: string): Card[] =>
  ranks.split(" ").map((rank, i) => `${rank}${"SHDCS"[i]}` as Card);

describe("deck", () => {
  it("has 52 distinct cards, 4 per rank", () => {
    const deck = newDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck).size).toBe(52);
    for (const rank of RANKS) expect(deck.filter((c) => cardRank(c) === rank)).toHaveLength(4);
    expect(deck.every(isCard)).toBe(true);
  });

  it("rejects values that are not cards and splits rank and suit", () => {
    for (const v of ["1S", "10X", "", null, 10, undefined]) expect(isCard(v)).toBe(false);
    expect(cardRank("10H")).toBe("10");
    expect(cardSuit("10H")).toBe("H");
  });
});

describe("deal and draw", () => {
  it.each([1, MAX_PLAYERS])("deals %i players in seat order, banker last, twice", (players) => {
    const deck = newDeck();
    const seats = players + 1;
    const dealt = deal(deck, players);
    expect(dealt.hands).toHaveLength(players);
    dealt.hands.forEach((cards, i) => expect(cards).toEqual([deck[i], deck[seats + i]]));
    expect(dealt.banker).toEqual([deck[players], deck[seats + players]]);
    expect(dealt.deck).toEqual(deck.slice(2 * seats));
    expect(dealt.deck).toHaveLength(52 - 2 * seats);
    expect(deck).toEqual(newDeck());
  });

  it("refuses 0 and 7 players", () => {
    expect(() => deal(newDeck(), 0)).toThrow(RangeError);
    expect(() => deal(newDeck(), 7)).toThrow(RangeError);
  });

  it("draws deck[0] and leaves the inputs unchanged", () => {
    const cards = hand("2 3");
    const deck: Card[] = ["KS", "4H"];
    expect(drawCard(cards, deck)).toEqual({ cards: [...cards, "KS"], deck: ["4H"] });
    expect(cards).toEqual(hand("2 3"));
    expect(deck).toEqual(["KS", "4H"]);
    expect(() => drawCard(cards, [])).toThrow();
  });
});

describe("ace by hand size", () => {
  it.each<[string, HandKind, number]>([
    ["A 5", "points", 16],
    ["A 9", "points", 20],
    ["A A", "xi_bang", 21],
    ["A 10", "xi_dach", 21],
    ["10 A", "xi_dach", 21],
    ["A J", "xi_dach", 21],
    ["J A", "xi_dach", 21],
    ["A Q", "xi_dach", 21],
    ["Q A", "xi_dach", 21],
    ["A K", "xi_dach", 21],
    ["K A", "xi_dach", 21],
    ["A 5 5", "points", 21],
    ["A 9 5", "points", 15],
    ["A K Q", "points", 21],
    ["A A 9", "points", 21],
    ["A A A", "points", 21],
    ["A 2 3", "points", 16],
    ["A 2 3 2", "points", 8],
    ["A A A A", "points", 4],
    ["A 5 5 5", "points", 16],
    ["A A 2 2 3", "ngu_linh", 9],
    ["A K 5 3 2", "ngu_linh", 21],
    ["A K Q 2 3", "quac", 26],
  ])("%s is %s %i", (ranks, kind, total) => {
    expect(evaluateHand(hand(ranks))).toEqual({ kind, total });
  });
});

describe("kinds", () => {
  it("a three-card 21 with an ace and a ten is points, not xì dách", () => {
    expect(evaluateHand(hand("A 10 J"))).toEqual({ kind: "points", total: 21 });
  });

  it("five cards over 21 is quắc", () => {
    expect(evaluateHand(hand("6 6 6 2 3")).kind).toBe("quac");
  });
});

describe("ranking matrix", () => {
  // Strongest first.
  const KINDS: [HandKind, string][] = [
    ["xi_bang", "A A"],
    ["xi_dach", "A K"],
    ["ngu_linh", "2 3 4 2 3"],
    ["points", "10 8"],
    ["quac", "10 8 7"],
  ];
  const pairs = KINDS.flatMap(([pk, p], i) =>
    KINDS.map(([bk, b], j) => ({ pk, bk, p, b, order: Math.sign(j - i) })),
  );

  const check = (p: string, b: string, order: number, winning: HandKind) => {
    const multiplier = order === 0 ? 0 : winning === "points" ? 1 : 2;
    const result = order > 0 ? "win" : order < 0 ? "lose" : "tie";
    expect(compareHands(hand(p), hand(b))).toBe(order);
    expect(compareHands(hand(b), hand(p))).toBe(order === 0 ? 0 : -order);
    const settlement = settle(hand(p), hand(b), 10);
    // toEqual tells -0 from 0.
    expect(settlement).toEqual({ result, multiplier, delta: order * multiplier * 10 || 0 });
  };

  it("covers 25 ordered pairs", () => expect(pairs).toHaveLength(25));

  it.each(pairs)("player $pk against banker $bk", ({ pk, bk, p, b, order }) => {
    check(p, b, order, order > 0 ? pk : bk);
  });

  it.each<[string, string, number]>([
    ["10 9", "10 8", 1],
    ["10 7", "10 8", -1],
    ["10 8", "9 9", 0],
  ])("points %s against %s", (p, b, order) => check(p, b, order, "points"));

  it("ties two ngũ linh and two quắc of different totals", () => {
    check("2 2 2 2 3", "2 3 4 5 6", 0, "ngu_linh");
    check("10 8 4", "10 8 9", 0, "quac");
  });
});

describe("under 16 at a banker natural", () => {
  it.each(["A A", "A Q"])("loses 2 x bet against %s", (banker) => {
    expect(settle(hand("5 6"), hand(banker), 10)).toEqual({
      result: "lose",
      multiplier: 2,
      delta: -20,
    });
  });
});

describe("allowedActions", () => {
  it.each<[string, boolean, boolean]>([
    ["10 5", true, false],
    ["10 6", true, true],
    ["10 6 5", true, true],
    ["10 6 6", false, true],
    ["2 3 4 5 6", false, true],
    ["A A 2 2 3", false, true],
    ["A K", false, true],
    ["A A", false, true],
    ["A 2 3", true, true],
    ["A 2 3 2", true, false],
  ])("%s: draw %s, stand %s", (ranks, draw, stand) => {
    expect(allowedActions(hand(ranks))).toEqual({ draw, stand });
  });
});

describe("playTimeout", () => {
  const run = (ranks: string, deck: Card[]) => playTimeout(hand(ranks), deck);

  it("draws nothing at 16 or more, or with a special hand", () => {
    for (const ranks of ["10 6", "A A", "A K"]) {
      expect(run(ranks, ["2S"])).toEqual({ cards: hand(ranks), deck: ["2S"], drawn: 0 });
    }
  });

  it("draws until the first hand that may stand", () => {
    expect(run("10 2", ["2D", "3D", "4D"])).toMatchObject({ deck: ["4D"], drawn: 2 }); // 17
    expect(run("10 5", ["KD", "4D"])).toMatchObject({ deck: ["4D"], drawn: 1 }); // quắc
    const five = run("2 2", ["2D", "2C", "3D", "4D"]);
    expect(evaluateHand(five.cards)).toEqual({ kind: "ngu_linh", total: 11 });
    expect(five).toMatchObject({ deck: ["4D"], drawn: 3 });
  });

  it("leaves the inputs unchanged and repeats", () => {
    const cards = hand("10 2");
    const deck: Card[] = ["5D", "3D"];
    const first = playTimeout(cards, deck);
    expect(playTimeout(cards, deck)).toEqual(first);
    expect(cards).toEqual(hand("10 2"));
    expect(deck).toEqual(["5D", "3D"]);
  });

  it("consumes consecutive cards for two hands in seat order", () => {
    const first = run("10 2", ["5D", "4D", "9D"]);
    const second = playTimeout(hand("10 3"), first.deck);
    expect(first.cards.at(-1)).toBe("5D");
    expect(second.cards.at(-1)).toBe("4D");
    expect(second.deck).toEqual(["9D"]);
  });
});
