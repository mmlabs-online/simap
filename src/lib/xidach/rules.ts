/** Xì dách rules (GAM-14): cards, deal, hand value, ranking, settlement and timeout play. Pure code. */
export const SUITS = ["S", "H", "D", "C"] as const; // spades, hearts, diamonds, clubs
export type Suit = (typeof SUITS)[number];
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
export type Rank = (typeof RANKS)[number];
export type Card = `${Rank}${Suit}`;

export const MAX_PLAYERS = 6; // banker not counted (D254)
export const MAX_HAND_CARDS = 5;
export const MIN_STAND_TOTAL = 16;
export const HOLD_MULTIPLIER = 2; // a player's hold is 2 x bet; the bank must cover 2 x all bets

/** 52 cards, fixed order (RANKS within SUITS), unshuffled. */
export function newDeck(): Card[] {
  return SUITS.flatMap((suit) => RANKS.map((rank): Card => `${rank}${suit}`));
}

const CARDS: ReadonlySet<unknown> = new Set(newDeck());

export function isCard(v: unknown): v is Card {
  return CARDS.has(v);
}

export function cardRank(card: Card): Rank {
  return card.slice(0, -1) as Rank;
}

export function cardSuit(card: Card): Suit {
  return card.slice(-1) as Suit;
}

export type Deal = { hands: Card[][]; banker: Card[]; deck: Card[] };

/** `players` 1..MAX_PLAYERS, else throws RangeError. One card to each player in seat order then the banker, twice.
 *  `hands[0]` is the lowest seat. `deck` is what is left. */
export function deal(deck: readonly Card[], players: number): Deal {
  if (!Number.isInteger(players) || players < 1 || players > MAX_PLAYERS) {
    throw new RangeError(`players must be 1 to ${MAX_PLAYERS}`);
  }
  const seats = players + 1;
  const hands = Array.from({ length: players }, (_, i) => [deck[i], deck[seats + i]]);
  return { hands, banker: [deck[players], deck[seats + players]], deck: deck.slice(2 * seats) };
}

export type Draw = { cards: Card[]; deck: Card[] };

/** Moves deck[0] to the end of the hand. Throws on an empty deck. Does not check allowedActions. */
export function drawCard(cards: readonly Card[], deck: readonly Card[]): Draw {
  if (deck.length === 0) throw new RangeError("empty deck");
  return { cards: [...cards, deck[0]], deck: deck.slice(1) };
}

export type HandKind = "xi_bang" | "xi_dach" | "ngu_linh" | "points" | "quac";
export type HandValue = { kind: HandKind; total: number };

function points(card: Card): number {
  const rank = cardRank(card);
  if (rank === "A") return 1;
  return rank === "J" || rank === "Q" || rank === "K" ? 10 : Number(rank);
}

/** With 3 cards or fewer each ace takes 1, 10 or 11: the best total not over 21, else all aces 1. */
function handTotal(cards: readonly Card[]): number {
  const low = cards.reduce((sum, card) => sum + points(card), 0);
  if (cards.length > 3) return low;
  let totals = [low];
  for (const card of cards) {
    if (cardRank(card) === "A") totals = totals.flatMap((t) => [t, t + 9, t + 10]);
  }
  return Math.max(low, ...totals.filter((t) => t <= 21));
}

export function evaluateHand(cards: readonly Card[]): HandValue {
  if (cards.length === 2) {
    const aces = cards.filter((c) => cardRank(c) === "A").length;
    if (aces === 2) return { kind: "xi_bang", total: 21 };
    if (aces === 1 && cards.some((c) => points(c) === 10)) return { kind: "xi_dach", total: 21 };
  }
  const total = handTotal(cards);
  if (total > 21) return { kind: "quac", total };
  return { kind: cards.length === MAX_HAND_CARDS ? "ngu_linh" : "points", total };
}

const STRENGTH: Record<HandKind, number> = {
  quac: 0,
  points: 1,
  ngu_linh: 2,
  xi_dach: 3,
  xi_bang: 4,
};

/** 1 when `a` is stronger, -1 when `b` is, 0 for a tie. */
export function compareHands(a: readonly Card[], b: readonly Card[]): -1 | 0 | 1 {
  const x = evaluateHand(a);
  const y = evaluateHand(b);
  let diff = STRENGTH[x.kind] - STRENGTH[y.kind];
  if (diff === 0 && x.kind === "points") diff = x.total - y.total;
  return diff > 0 ? 1 : diff < 0 ? -1 : 0;
}

export type Result = "win" | "lose" | "tie"; // always from the player's side
export type Multiplier = 0 | 1 | 2;
export type Settlement = {
  result: Result;
  /** Set by the winning hand; 0 on a tie. */
  multiplier: Multiplier;
  /** Cookies from the banker to the player: +m*bet, -m*bet or 0 (never -0). */
  delta: number;
};

/** `bet` is a whole number >= 1, validated by the caller. */
export function settle(player: readonly Card[], banker: readonly Card[], bet: number): Settlement {
  const order = compareHands(player, banker);
  if (order === 0) return { result: "tie", multiplier: 0, delta: 0 };
  const winner = evaluateHand(order > 0 ? player : banker);
  const multiplier = winner.kind === "points" ? 1 : 2;
  return order > 0
    ? { result: "win", multiplier, delta: multiplier * bet }
    : { result: "lose", multiplier, delta: -multiplier * bet };
}

export type AllowedActions = { draw: boolean; stand: boolean };

export function allowedActions(cards: readonly Card[]): AllowedActions {
  const { kind, total } = evaluateHand(cards);
  const draw =
    cards.length < MAX_HAND_CARDS && total <= 21 && kind !== "xi_bang" && kind !== "xi_dach";
  return { draw, stand: total >= MIN_STAND_TOTAL || !draw };
}

export type TimeoutPlay = { cards: Card[]; deck: Card[]; drawn: number };

/** Player or banker: draws while `stand` is not allowed, then stops. Inputs are not changed. */
export function playTimeout(cards: readonly Card[], deck: readonly Card[]): TimeoutPlay {
  let play: Draw = { cards: [...cards], deck: [...deck] };
  while (!allowedActions(play.cards).stand) play = drawCard(play.cards, play.deck);
  return { ...play, drawn: play.cards.length - cards.length };
}
