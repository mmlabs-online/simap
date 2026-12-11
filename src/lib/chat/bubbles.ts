import type { RoomPresenceMember } from "@/lib/presence/types";
import type { ChatMessageDto } from "./types";

export const BUBBLE_MS = 5000;
export const BUBBLE_CHARS = 40;

export type Bubble = { text: string; image: boolean; expiresAt: number };
/** What the map shows for a seat: the text, or the "Image" label when `image` (never the picture, D44). */
export type SeatBubble = { text: string; image: boolean };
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
    if (m.deleted) continue;
    if (m.image) {
      next = {
        ...next,
        [m.author.memberId]: { text: "", image: true, expiresAt: now + BUBBLE_MS },
      };
      continue;
    }
    if (m.body === null) continue;
    const text = bubbleText(m.body);
    if (text === "") continue;
    next = { ...next, [m.author.memberId]: { text, image: false, expiresAt: now + BUBBLE_MS } };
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

/** Seat id to bubble, for members present on the map at a seat of this room, with a live bubble. */
export function bubbleSeats(
  bubbles: Bubbles,
  members: readonly Pick<RoomPresenceMember, "memberId" | "seatId">[],
  seatIds: ReadonlySet<string>,
  now: number,
): Record<string, SeatBubble> {
  const out: Record<string, SeatBubble> = {};
  for (const m of members) {
    const b = bubbles[m.memberId];
    if (b && b.expiresAt > now && seatIds.has(m.seatId))
      out[m.seatId] = { text: b.text, image: b.image };
  }
  return out;
}
