/** Xì dách answer types and the one viewer filter (GAM-16): who sees the bank and each bet. */
import { betCap } from "./round";
import type { Card } from "./rules";

export type XidachStatus = "betting" | "players" | "banker" | "finished" | "cancelled";

type Person = { memberId: string; name: string };
type Seated = Person & { cardCount: number; cards: Card[] | null };

export type RoundView = {
  id: string;
  roomId: string;
  status: XidachStatus;
  you: "banker" | "player" | "spectator";
  minBet: number;
  maxBet: number;
  deadlineAt: string | null;
  /** `bank`: key only for the banker. */
  banker: Seated & { bank?: number };
  /** `bet`: key only for its player and the banker. */
  players: (Seated & { seat: number; bet?: number })[];
  /** Key only for a member who could still bet. */
  betCap?: number;
};

export type XidachAnswer = { serverNow: string; round: RoundView };
export type RoomXidachState = {
  serverNow: string;
  hasTable: boolean;
  enabled: boolean;
  round: RoundView | null;
};
export type MyXidachState = {
  serverNow: string;
  enabled: boolean;
  balance: number | null;
  round: RoundView | null;
};

/** The stored round, without any card: SIM-284 adds them on purpose. */
export type RoundRecord = {
  id: string;
  roomId: string;
  status: XidachStatus;
  minBet: number;
  maxBet: number;
  bank: number;
  betTotal: number;
  deadlineAt: number | null;
  banker: Person;
  hands: (Person & { seat: number; bet: number })[];
};

const seated = (p: Person): Seated => ({
  memberId: p.memberId,
  name: p.name,
  cardCount: 0,
  cards: null,
});

/** `viewerId` null = grant account. A key the viewer may not see is left out, never null. */
export function roundViewFor(viewerId: string | null, r: RoundRecord, now: number): RoundView {
  const you =
    viewerId === r.banker.memberId
      ? "banker"
      : r.hands.some((h) => h.memberId === viewerId)
        ? "player"
        : "spectator";
  const couldBet =
    viewerId !== null &&
    you === "spectator" &&
    r.status === "betting" &&
    r.deadlineAt !== null &&
    now < r.deadlineAt;
  return {
    id: r.id,
    roomId: r.roomId,
    status: r.status,
    you,
    minBet: r.minBet,
    maxBet: r.maxBet,
    deadlineAt: r.deadlineAt === null ? null : new Date(r.deadlineAt).toISOString(),
    banker: { ...seated(r.banker), ...(you === "banker" && { bank: r.bank }) },
    players: r.hands.map((h) => ({
      ...seated(h),
      seat: h.seat,
      ...((you === "banker" || h.memberId === viewerId) && { bet: h.bet }),
    })),
    ...(couldBet && { betCap: betCap(r) }),
  };
}
