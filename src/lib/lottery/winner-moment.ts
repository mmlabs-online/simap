import type { SeatBubble } from "@/lib/chat/bubbles";
import type { RoomPresenceMember } from "@/lib/presence/types";
import { STATUS_DOT } from "@/lib/sprites/overlay";
import { ROLL_MS, type KioskMoment } from "./kiosk-view";

export type WinnerSeat = { cookies: number };

type MemberAt = Pick<RoomPresenceMember, "displayName" | "seatId">;

/**
 * The winners present in the room (GAM-04, default of batch 2026-12-16-4): exact display-name match (NFC, no trimming
 * or case folding) among the members at a seat of this room. A name two present members share is skipped. A name
 * appears once per winning ticket, so a member with two winning tickets gets twice the prize. Names hidden gives `{}`.
 */
export function winnerSeats(
  result: { winners: readonly string[] | null; prizePerTicket: number },
  members: readonly MemberAt[],
  seatIds: ReadonlySet<string>,
): Record<string, WinnerSeat> {
  if (result.winners === null || result.prizePerTicket <= 0) return {};
  const tickets = new Map<string, number>();
  for (const w of result.winners) {
    const n = w.normalize("NFC");
    tickets.set(n, (tickets.get(n) ?? 0) + 1);
  }
  const present = new Map<string, string[]>();
  for (const m of members) {
    if (!seatIds.has(m.seatId)) continue;
    const n = m.displayName.normalize("NFC");
    present.set(n, [...(present.get(n) ?? []), m.seatId]);
  }
  const out: Record<string, WinnerSeat> = {};
  for (const [name, count] of tickets) {
    const seats = present.get(name);
    if (seats?.length === 1) out[seats[0]!] = { cookies: count * result.prizePerTicket };
  }
  return out;
}

export const CONFETTI_MAX = 24;
export type ConfettiParticle = { dx: number; dy: number; delay: number; colour: string };
const CONFETTI_COLOURS = [
  STATUS_DOT.occupied,
  STATUS_DOT.mine,
  STATUS_DOT.pending,
  STATUS_DOT.cannot,
] as const;

const hash = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
};

/** A deterministic burst: `n` (at most 24) particles flying out and up, a pure function of the seed. */
export function confettiParticles(seed: string, n: number): ConfettiParticle[] {
  const count = Math.max(0, Math.min(CONFETTI_MAX, Math.floor(n)));
  let s = hash(seed) || 1;
  const next = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 0x100000000;
  };
  return Array.from({ length: count }, (_, i) => {
    const angle = (-Math.PI * (0.1 + 0.8 * next())) as number;
    const dist = 24 + 28 * next();
    return {
      dx: Math.round(Math.cos(angle) * dist),
      dy: Math.round(Math.sin(angle) * dist),
      delay: Math.round(next() * 120),
      colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length]!,
    };
  });
}

/** Milliseconds from `serverMs` to the flip from roll to bubble; 0 when reduced or already past. */
export function phaseDelay(m: KioskMoment, serverMs: number, reduced: boolean): number {
  if (reduced) return 0;
  return Math.max(0, m.t0 + ROLL_MS - serverMs);
}

export type WinnerEffects = {
  bubbles: Record<string, SeatBubble>;
  confetti: Record<string, { drawId: string }>;
};

const NONE: WinnerEffects = { bubbles: {}, confetti: {} };

/** The prize bubble and the confetti of the winners in the room; empty outside the bubble phase. No confetti when reduced. */
export function winnerEffects(i: {
  moment: KioskMoment | null;
  phase: "roll" | "bubble" | null;
  reduced: boolean;
  members: readonly MemberAt[];
  seatIds: ReadonlySet<string>;
  prize: (cookies: number) => string;
}): WinnerEffects {
  if (!i.moment || i.phase !== "bubble") return NONE;
  const seats = winnerSeats(i.moment.result, i.members, i.seatIds);
  const bubbles: Record<string, SeatBubble> = {};
  const confetti: Record<string, { drawId: string }> = {};
  for (const [seatId, w] of Object.entries(seats)) {
    bubbles[seatId] = { text: i.prize(w.cookies), image: false };
    if (!i.reduced) confetti[seatId] = { drawId: i.moment.result.id };
  }
  return { bubbles, confetti };
}
