import { describe, expect, it } from "vitest";
import {
  advance,
  dealTable,
  drawFor,
  publicChange,
  returnsOf,
  standFor,
  tableProblem,
  type Table,
} from "./phases";
import { BANKER_MS, MAX_BANK, PLAYERS_MS } from "./round";
import { evaluateHand, newDeck, playTimeout, type Card } from "./rules";

const AT = Date.UTC(2026, 11, 29);

const betting = (bets: number[], bank = 1_000): Table => ({
  status: "betting",
  bank,
  deadlineAt: AT + 60_000,
  dealtAt: null,
  endedAt: null,
  deck: null,
  bankerCards: [],
  hands: bets.map((bet, i) => ({
    seat: i + 1,
    bet,
    cards: [],
    ended: false,
    result: null,
    amount: null,
  })),
});
const total = (t: Table) => t.hands.reduce((n, h) => n + h.bet, 0);

const stack = (first: Card[]): Card[] => [...first, ...newDeck().filter((c) => !first.includes(c))];
/** Deals these hands and the banker's, then `next`. */
const dealDeck = (hands: Card[][], banker: Card[], next: Card[] = []) =>
  stack([...hands.map((h) => h[0]!), banker[0]!, ...hands.map((h) => h[1]!), banker[1]!, ...next]);

/** A seeded generator, so a failing deck can be found again. */
function random(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 48_271) % 2_147_483_647) / 2_147_483_647;
}
function shuffled(rnd: () => number): Card[] {
  const deck = newDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

describe("deal", () => {
  it("1 and 6 players: two cards each in seat order, the players' deadline", () => {
    for (const n of [1, 6]) {
      const bets = Array.from({ length: n }, () => 5);
      const deck = dealDeck(
        bets.map((_, i) => newDeck().slice(13 + 2 * i, 15 + 2 * i)),
        ["5S", "9C"],
      );
      const t = dealTable(betting(bets), deck, AT);
      expect(t).toMatchObject({ status: "players", deadlineAt: AT + PLAYERS_MS, dealtAt: AT });
      expect(t.deck).toEqual(deck);
      expect(t.bankerCards).toEqual(["5S", "9C"]);
      expect(t.hands.map((h) => h.cards)).toEqual(
        bets.map((_, i) => newDeck().slice(13 + 2 * i, 15 + 2 * i)),
      );
      expect(tableProblem(t, total(t))).toBeNull();
    }
  });

  it.each([
    [["AS", "AH"] as Card[], -20],
    [["AS", "KH"] as Card[], -20],
  ])("a banker's %j goes straight to the reveal", (banker, amount) => {
    const t = dealTable(betting([10]), dealDeck([["9S", "8H"]], banker), AT);
    expect(t).toMatchObject({ status: "finished", deadlineAt: null, dealtAt: AT, endedAt: AT });
    expect(t.hands[0]).toMatchObject({ ended: true, result: "lose", amount });
    expect(tableProblem(t, 10)).toBeNull();
  });
});

describe("draw and stand", () => {
  it("five cards, over 21 and special hands do not end by themselves", () => {
    const deck = dealDeck(
      [
        ["2S", "3S"],
        ["AS", "KS"],
      ],
      ["9H", "8H"],
      ["2H", "2D", "2C"],
    );
    let t = dealTable(betting([1, 1]), deck, AT);
    for (let i = 0; i < 3; i++) t = drawFor(t, 1);
    expect(t.hands[0]!.cards).toEqual(["2S", "3S", "2H", "2D", "2C"]);
    expect(evaluateHand(t.hands[0]!.cards).kind).toBe("ngu_linh");
    expect(t).toMatchObject({ status: "players", deadlineAt: AT + PLAYERS_MS });
    expect(t.hands.map((h) => h.ended)).toEqual([false, false]);

    const bust = drawFor(
      dealTable(betting([1]), dealDeck([["KS", "QS"]], ["9H", "8H"], ["5D"]), AT),
      1,
    );
    expect(evaluateHand(bust.hands[0]!.cards).kind).toBe("quac");
    expect(bust.hands[0]!.ended).toBe(false);
  });

  it("the last stand starts the banker's phase; only that stand is a public change", () => {
    const t = dealTable(
      betting([1, 1]),
      dealDeck(
        [
          ["9S", "8S"],
          ["9D", "8D"],
        ],
        ["9H", "7H"],
      ),
      AT,
    );
    const first = standFor(t, 2, AT + 1000);
    expect(first.status).toBe("players");
    expect(publicChange(t, first)).toBe(false);
    const second = standFor(first, 1, AT + 2000);
    expect(second).toMatchObject({ status: "banker", deadlineAt: AT + 2000 + BANKER_MS });
    expect(publicChange(first, second)).toBe(true);
    expect(publicChange(second, drawFor(second, "banker"))).toBe(true);
    const done = standFor(second, "banker", AT + 3000);
    expect(done).toMatchObject({ status: "finished", endedAt: AT + 3000, deadlineAt: null });
    expect(done.hands.map((h) => [h.result, h.amount])).toEqual([
      ["win", 1],
      ["win", 1],
    ]);
  });
});

describe("one step or many", () => {
  const shuffleOnce = (deck: Card[]) => () => deck;

  it("advance in one late call equals advance at each deadline", () => {
    const rnd = random(7);
    for (let i = 0; i < 300; i++) {
      const bets = Array.from({ length: 1 + (i % 6) }, (_, n) => n + 1);
      const deck = shuffled(rnd);
      const start = betting(bets);
      const late = advance(start, AT + 86_400_000, shuffleOnce(deck));
      let stepped = start;
      while (stepped.deadlineAt !== null) {
        stepped = advance(stepped, stepped.deadlineAt, shuffleOnce(deck));
      }
      expect(late).toEqual(stepped);
      expect(late.status).toBe("finished");
      expect(tableProblem(late, total(late))).toBeNull();
    }
  });

  it("a time is over at its deadline and not before; next deadlines come from the stored ones", () => {
    const deck = dealDeck([["9S", "8S"]], ["9H", "7H"]);
    const start = betting([3]);
    expect(advance(start, start.deadlineAt! - 1, shuffleOnce(deck))).toBe(start);
    const dealt = advance(start, start.deadlineAt!, shuffleOnce(deck));
    expect(dealt).toMatchObject({
      status: "players",
      dealtAt: start.deadlineAt,
      deadlineAt: start.deadlineAt! + PLAYERS_MS,
    });
    const banker = advance(dealt, dealt.deadlineAt! + 5_000, shuffleOnce(deck));
    expect(banker).toMatchObject({ status: "banker", deadlineAt: dealt.deadlineAt! + BANKER_MS });
    const done = advance(banker, banker.deadlineAt!, shuffleOnce(deck));
    expect(done).toMatchObject({ status: "finished", endedAt: banker.deadlineAt });
  });

  it("an empty betting round is not moved and no deck is shuffled", () => {
    const empty = betting([]);
    const shuffle = () => {
      throw new Error("shuffled");
    };
    expect(advance(empty, AT + 100_000, shuffle)).toBe(empty);
  });

  it("open hands are played in seat order from the deck, ended ones are left", () => {
    const deck = dealDeck(
      [
        ["2S", "3S"],
        ["2H", "3H"],
        ["2D", "3D"],
      ],
      ["KH", "7H"],
      ["KS", "AS", "KD", "AD"],
    );
    let t = dealTable(betting([1, 1, 1]), deck, AT);
    t = standFor(t, 2, AT);
    const after = advance(t, t.deadlineAt!, () => deck);
    expect(after.hands.map((h) => h.cards)).toEqual([
      playTimeout(["2S", "3S"], ["KS", "AS"]).cards,
      ["2H", "3H"],
      playTimeout(["2D", "3D"], ["KD", "AD"]).cards,
    ]);
    expect(after.hands.every((h) => h.ended && h.result === null)).toBe(true);
  });
});

describe("returnsOf and tableProblem", () => {
  const banker: Card[] = ["KH", "8H"]; // 18
  it.each([
    [["KS", "9S"] as Card[], "win", 10, 30],
    [["KS", "7S"] as Card[], "lose", -10, 10],
    [["KS", "8S"] as Card[], "tie", 0, 20],
    [["AS", "KS"] as Card[], "win", 20, 40],
    [["AS", "AD"] as Card[], "win", 20, 40],
  ])("%j: %s", (cards, result, amount, back) => {
    const t = standFor(dealTable(betting([10]), dealDeck([cards], banker), AT), "banker", AT);
    expect(t.hands[0]).toMatchObject({ result, amount });
    expect(returnsOf(t)).toEqual({ banker: 1_000 - amount, players: [{ seat: 1, amount: back }] });
  });

  it("a lose at 2 x leaves the player nothing", () => {
    const t = dealTable(betting([10]), dealDeck([["KS", "7S"]], ["AH", "KH"]), AT);
    expect(returnsOf(t)).toEqual({ banker: 1_020, players: [{ seat: 1, amount: 0 }] });
  });

  it("the rows sum to 0 for random rounds, also with the largest bank", () => {
    const rnd = random(11);
    for (let i = 0; i < 500; i++) {
      const n = 1 + Math.floor(rnd() * 6);
      const largest = i % 5 === 0;
      const bets = Array.from({ length: n }, () =>
        largest ? MAX_BANK / 2 / n : 1 + Math.floor(rnd() * 50),
      ).map(Math.floor);
      const bank = largest ? MAX_BANK : 2 * bets.reduce((a, b) => a + b, 0);
      const deck = shuffled(rnd);
      const t = advance(betting(bets, bank), AT + 1_000_000, () => deck);
      const r = returnsOf(t);
      const held = bank + bets.reduce((sum, b) => sum + 2 * b, 0);
      expect(r.players.reduce((sum, p) => sum + p.amount, r.banker)).toBe(held);
      expect(r.banker).toBeGreaterThanOrEqual(0);
      expect(r.banker).toBeLessThanOrEqual(2_000_000_000);
      for (const p of r.players) expect(p.amount).toBeGreaterThanOrEqual(0);
    }
  });

  it("names each problem with a fixed word", () => {
    const deck = dealDeck(
      [
        ["9S", "8S"],
        ["9D", "8D"],
      ],
      ["9H", "7H"],
    );
    const t = dealTable(betting([1, 2]), deck, AT);
    const hands = (a: Card[], b: Card[]): Table => ({
      ...t,
      hands: [
        { ...t.hands[0]!, cards: a },
        { ...t.hands[1]!, cards: b },
      ],
    });
    expect(tableProblem(t, 3)).toBeNull();
    expect(tableProblem({ ...t, deck: null }, 3)).toBe("deck");
    expect(tableProblem({ ...t, deck: [...deck.slice(1), deck[1]!] }, 3)).toBe("deck");
    expect(tableProblem(hands(["9S"], ["9D", "8D"]), 3)).toBe("hand_size");
    expect(tableProblem({ ...t, bankerCards: [] }, 3)).toBe("hand_size");
    expect(tableProblem(hands(["9S", "9S"], ["9D", "8D"]), 3)).toBe("repeated_card");
    expect(tableProblem(hands(["9S", "8S"], ["9S", "8D"]), 3)).toBe("repeated_card");
    expect(tableProblem({ ...t, bankerCards: ["9S", "7H"] }, 3)).toBe("repeated_card");
    expect(tableProblem(hands(["9S", "8S"], ["9D", "KD"]), 3)).toBe("not_deck_order");
    expect(tableProblem({ ...t, hands: [t.hands[1]!, t.hands[0]!] }, 3)).toBe("seats");
    expect(tableProblem(t, 4)).toBe("bet_total");
    expect(tableProblem({ ...t, status: "finished" }, 3)).toBe("result");
  });
});
