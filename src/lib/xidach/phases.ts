/**
 * The phases of a xì dách round (GAM-15): deal, draw, stand, time-outs, settlement and what a table may look like.
 * Pure code. Nothing here returns or throws a card as text.
 */
import { BANKER_MS, PLAYERS_MS } from "./round";
import {
  deal,
  evaluateHand,
  HOLD_MULTIPLIER,
  isCard,
  MAX_HAND_CARDS,
  newDeck,
  playTimeout,
  settle,
  type Card,
  type Result,
} from "./rules";

export type Hand = {
  seat: number;
  bet: number;
  cards: Card[];
  ended: boolean;
  /** `result` and `amount` are from the player's side, both set when the round finishes. */
  result: Result | null;
  amount: number | null;
};

export type Table = {
  status: "betting" | "players" | "banker" | "finished";
  bank: number;
  deadlineAt: number | null;
  dealtAt: number | null;
  endedAt: number | null;
  /** All 52 cards in dealt order, from the deal on. */
  deck: Card[] | null;
  bankerCards: Card[];
  /** In seat order. */
  hands: Hand[];
};

export type Who = "banker" | number;

const dealtCount = (t: Table): number =>
  t.hands.reduce((n, h) => n + h.cards.length, t.bankerCards.length);

/** The cards not dealt yet, next card first. */
const rest = (t: Table): Card[] => t.deck!.slice(dealtCount(t));

/** The reveal: every hand is settled against the banker's. */
function finish(t: Table, at: number): Table {
  return {
    ...t,
    status: "finished",
    deadlineAt: null,
    endedAt: at,
    hands: t.hands.map((h) => {
      const { result, delta } = settle(h.cards, t.bankerCards, h.bet);
      return { ...h, ended: true, result, amount: delta };
    }),
  };
}

/** `betting` with at least one hand. A banker's xì bàng or xì dách goes straight to the reveal. */
export function dealTable(t: Table, deck: readonly Card[], at: number): Table {
  const d = deal(deck, t.hands.length);
  const dealt: Table = {
    ...t,
    status: "players",
    deadlineAt: at + PLAYERS_MS,
    dealtAt: at,
    deck: [...deck],
    bankerCards: d.banker,
    hands: t.hands.map((h, i) => ({ ...h, cards: d.hands[i]! })),
  };
  const { kind } = evaluateHand(d.banker);
  return kind === "xi_bang" || kind === "xi_dach" ? finish(dealt, at) : dealt;
}

/** One card to a hand. Never ends it. The caller has checked the phase and `allowedActions`. */
export function drawFor(t: Table, who: Who): Table {
  const next = rest(t)[0];
  if (next === undefined) throw new RangeError("empty deck");
  return who === "banker"
    ? { ...t, bankerCards: [...t.bankerCards, next] }
    : {
        ...t,
        hands: t.hands.map((h) => (h.seat === who ? { ...h, cards: [...h.cards, next] } : h)),
      };
}

const toBanker = (t: Table, at: number): Table => ({
  ...t,
  status: "banker",
  deadlineAt: at + BANKER_MS,
});

/** Ends a hand. The last player's stand starts the banker's phase; the banker's ends the round. */
export function standFor(t: Table, who: Who, at: number): Table {
  if (who === "banker") return finish(t, at);
  const next = { ...t, hands: t.hands.map((h) => (h.seat === who ? { ...h, ended: true } : h)) };
  return next.hands.every((h) => h.ended) ? toBanker(next, at) : next;
}

/** The server's play for every hand still open when the players' time is over, in seat order. */
function playersTimeOut(t: Table, at: number): Table {
  let next = t;
  for (const { seat, ended } of t.hands) {
    if (ended) continue;
    const played = playTimeout(next.hands.find((h) => h.seat === seat)!.cards, rest(next)).cards;
    next = {
      ...next,
      hands: next.hands.map((h) => (h.seat === seat ? { ...h, cards: played, ended: true } : h)),
    };
  }
  return toBanker(next, at);
}

/**
 * Every phase whose deadline is <= `now`, in order. Next deadlines come from the stored ones, so a late read gives the
 * result an early one would. A betting round without a bet is not moved (it is cancelled elsewhere). Returns `t`
 * itself when nothing is due; `shuffle` is called only for a deal.
 */
export function advance(t: Table, now: number, shuffle: () => Card[]): Table {
  let next = t;
  while (next.deadlineAt !== null && now >= next.deadlineAt) {
    const at = next.deadlineAt;
    if (next.status === "betting") {
      if (next.hands.length === 0) break;
      next = dealTable(next, shuffle(), at);
    } else if (next.status === "players") {
      next = playersTimeOut(next, at);
    } else {
      next = finish({ ...next, bankerCards: playTimeout(next.bankerCards, rest(next)).cards }, at);
    }
  }
  return next;
}

/** What a finished round pays back: the player's hold and result, the bank and what the players lost to it. */
export function returnsOf(t: Table): {
  banker: number;
  players: { seat: number; amount: number }[];
} {
  return {
    banker: t.hands.reduce((left, h) => left - h.amount!, t.bank),
    players: t.hands.map((h) => ({ seat: h.seat, amount: HOLD_MULTIPLIER * h.bet + h.amount! })),
  };
}

const handSize = (cards: readonly Card[]) => cards.length >= 2 && cards.length <= MAX_HAND_CARDS;

/** What is wrong with a dealt table, as a fixed word (never a card), or null. */
export function tableProblem(t: Table, betTotal: number): string | null {
  const deck = t.deck;
  if (
    !deck ||
    deck.length !== newDeck().length ||
    new Set(deck.filter(isCard)).size !== deck.length
  )
    return "deck";
  if (!handSize(t.bankerCards) || !t.hands.every((h) => handSize(h.cards))) return "hand_size";
  const dealt = [...t.bankerCards, ...t.hands.flatMap((h) => h.cards)];
  if (new Set(dealt).size !== dealt.length) return "repeated_card";
  const prefix = new Set(deck.slice(0, dealt.length));
  if (!dealt.every((card) => prefix.has(card))) return "not_deck_order";
  if (t.hands.length === 0 || !t.hands.every((h, i) => h.seat === i + 1)) return "seats";
  if (t.hands.reduce((sum, h) => sum + h.bet, 0) !== betTotal) return "bet_total";
  if (
    t.status === "finished" &&
    !t.hands.every((h) => h.ended && h.result !== null && h.amount !== null)
  )
    return "result";
  return null;
}

/** May the change be signalled: the status or a card count differs. A stand that does not end the phase does not. */
export function publicChange(before: Table, after: Table): boolean {
  return before.status !== after.status || dealtCount(before) !== dealtCount(after);
}
