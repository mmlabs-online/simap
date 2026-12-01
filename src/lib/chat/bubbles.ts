import type { RoomPresenceMember } from "@/lib/presence/types";
import type { ChatMessageDto } from "./types";

export const BUBBLE_MS = 5000;
export const BUBBLE_CHARS = 40;

export type Bubble = { text: string; expiresAt: number };
/** One bubble per member id. */
export type Bubbles = Readonly<Record<string, Bubble>>;

/** The first 40 code points (after NFC, newlines collapsed, trimmed), then "…" when cut. */
export function bubbleText(body: string): string {
  const flat = body.normalize("NFC").replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  return chars.length > BUBBLE_CHARS ? `${chars.slice(0, BUBBLE_CHARS).join("")}…` : flat;
}

/** Adds a bubble per author of a poll batch; the newest message of a member replaces the older bubble. */
export function applyArrival(
  bubbles: Bubbles,
  messages: readonly ChatMessageDto[],
  now: number,
): Bubbles {
  let next = bubbles;
  for (const m of messages) {
    if (m.deleted || m.body === null) continue;
    const text = bubbleText(m.body);
    if (text === "") continue;
    next = { ...next, [m.author.memberId]: { text, expiresAt: now + BUBBLE_MS } };
  }
  return next;
}

/** Drops bubbles whose time is up (at exactly `expiresAt` they are gone). */
export function liveBubbles(bubbles: Bubbles, now: number): Bubbles {
  const entries = Object.entries(bubbles);
  const live = entries.filter(([, b]) => b.expiresAt > now);
  return live.length === entries.length ? bubbles : Object.fromEntries(live);
}

/** The earliest expiry, or null without bubbles. */
export function nextExpiry(bubbles: Bubbles): number | null {
  const times = Object.values(bubbles).map((b) => b.expiresAt);
  return times.length === 0 ? null : Math.min(...times);
}

/** Seat id to text, for members present on the map at a seat of this room, with a live bubble. */
export function bubbleSeats(
  bubbles: Bubbles,
  members: readonly Pick<RoomPresenceMember, "memberId" | "seatId">[],
  seatIds: ReadonlySet<string>,
  now: number,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of members) {
    const b = bubbles[m.memberId];
    if (b && b.expiresAt > now && seatIds.has(m.seatId)) out[m.seatId] = b.text;
  }
  return out;
}
