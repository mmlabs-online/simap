/** Xì dách answer types and the one viewer filter (GAM-16): who sees the bank, each bet and each card. */
import { betCap, REVEAL_MS } from "./round";
import type { Card, Result } from "./rules";

export type XidachStatus = "betting" | "players" | "banker" | "finished" | "cancelled";

type Person = { memberId: string; name: string };
type Seated = Person & {
  /** Everyone, once dealt. */
  cardCount: number;
  /** Own cards while running; every hand when finished; else null. */
  cards: Card[] | null;
};

/** Every optional key is left out when the viewer may not see it, never null. */
export type RoundView = {
  id: string;
  roomId: string;
  status: XidachStatus;
  you: "banker" | "player" | "spectator";
  minBet: number;
  maxBet: number;
  /** The end of the current phase; when finished, the end of the 10 s reveal; null when cancelled. */
  deadlineAt: string | null;
  /** `bank`: the banker only. `amount`: the banker only, when finished (their own net). */
  banker: Seated & { bank?: number; amount?: number };
  /**
   * `bet` and `amount`: its player and the banker. `result` (from the player's side) and `amount`: when finished;
   * `result` for every viewer.
   */
  players: (Seated & { seat: number; bet?: number; result?: Result; amount?: number })[];
  /** Status `players` or `banker`, a player only: the caller's own hand. */
  handEnded?: boolean;
  /** Betting, in the room read only, and only for a near member who is in no round (D260). */
  betCap?: number;
};

export type XidachAnswer = { serverNow: string; round: RoundView };
export type RoomXidachState = {
  serverNow: string;
  hasTable: boolean;
  enabled: boolean;
  /** The live round, or the one in its reveal. */
  round: RoundView | null;
};
export type MyXidachState = {
  serverNow: string;
  enabled: boolean;
  balance: number | null;
  /** The caller's live round, or their round in its reveal. */
  round: RoundView | null;
  /** Only when `round` is null: the caller's latest round of the last 24 h, finished or cancelled. */
  last?: RoundView;
};

type Held = Person & { cardCount: number; cards: Card[] | null };

/** The stored round, without the deck. Cards the viewer may not see may be here or not: the filter leaves them out. */
export type RoundRecord = {
  id: string;
  roomId: string;
  status: XidachStatus;
  minBet: number;
  maxBet: number;
  bank: number;
  betTotal: number;
  deadlineAt: number | null;
  endedAt: number | null;
  banker: Held;
  hands: (Held & {
    seat: number;
    bet: number;
    ended: boolean | null;
    result: Result | null;
    amount: number | null;
  })[];
};

/** `viewerId` null = grant account. `canBet`: the room read found a near member in no round (D260). */
export function roundViewFor(
  viewerId: string | null,
  r: RoundRecord,
  now: number,
  canBet = false,
): RoundView {
  const own = r.hands.find((h) => h.memberId === viewerId);
  const you = viewerId === r.banker.memberId ? "banker" : own ? "player" : "spectator";
  const finished = r.status === "finished";
  const running = r.status === "players" || r.status === "banker";
  const seated = (p: Held): Seated => ({
    memberId: p.memberId,
    name: p.name,
    cardCount: p.cardCount,
    cards: finished || p.memberId === viewerId ? p.cards : null,
  });
  const couldBet =
    canBet &&
    viewerId !== null &&
    you === "spectator" &&
    r.status === "betting" &&
    r.deadlineAt !== null &&
    now < r.deadlineAt;
  const until = finished && r.endedAt !== null ? r.endedAt + REVEAL_MS : r.deadlineAt;
  return {
    id: r.id,
    roomId: r.roomId,
    status: r.status,
    you,
    minBet: r.minBet,
    maxBet: r.maxBet,
    deadlineAt: until === null ? null : new Date(until).toISOString(),
    banker: {
      ...seated(r.banker),
      ...(you === "banker" && { bank: r.bank }),
      ...(you === "banker" &&
        finished && { amount: r.hands.reduce((net, h) => net - (h.amount ?? 0), 0) }),
    },
    players: r.hands.map((h) => {
      const sees = you === "banker" || h.memberId === viewerId;
      return {
        ...seated(h),
        seat: h.seat,
        ...(sees && { bet: h.bet }),
        ...(finished && h.result !== null && { result: h.result }),
        ...(sees && finished && h.amount !== null && { amount: h.amount }),
      };
    }),
    ...(running && own && { handEnded: own.ended === true }),
    ...(couldBet && { betCap: betCap(r) }),
  };
}
