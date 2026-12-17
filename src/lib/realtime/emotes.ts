import { seatKeyed } from "@/lib/presence/seat-presence";
import type { SeatedMember } from "@/lib/presence/types";

/** PRE-11: the fixed palette, in display order. The strings are the wire ids. */
export const EMOTES = ["wave", "thumbs_up", "heart", "laugh", "coffee"] as const;
export type Emote = (typeof EMOTES)[number];

export const isEmote = (v: unknown): v is Emote => (EMOTES as readonly unknown[]).includes(v);

/** An emote is shown for about 5 s. */
export const EMOTE_MS = 5000;

/** One live emote. `remainingMs` lets each client time the hide on its own clock. */
export type EmoteDto = { memberId: string; emote: Emote; seq: number; remainingMs: number };

/** GET /api/rooms/[id]/emotes. */
export type RoomEmotesResponse = { roomId: string; emotes: EmoteDto[] };

/** A live emote on this client's clock. `seq` makes a repeated identical emote look new. */
export type LiveEmote = { emote: Emote; seq: number; expiresAt: number };
/** One emote per member id. */
export type LiveEmotes = Readonly<Record<string, LiveEmote>>;

/** The whole room read replaces the client state. */
export function fromSnapshot(emotes: readonly EmoteDto[], receivedAt: number): LiveEmotes {
  const out: Record<string, LiveEmote> = {};
  for (const e of emotes) {
    out[e.memberId] = { emote: e.emote, seq: e.seq, expiresAt: receivedAt + e.remainingMs };
  }
  return out;
}

/** A newer emote of a member replaces the older one (the higher `seq` wins). */
export function mergeEmote(live: LiveEmotes, e: EmoteDto, receivedAt: number): LiveEmotes {
  const old = live[e.memberId];
  if (old && old.seq > e.seq) return live;
  return {
    ...live,
    [e.memberId]: { emote: e.emote, seq: e.seq, expiresAt: receivedAt + e.remainingMs },
  };
}

/** Drops emotes whose time is up (at exactly `expiresAt` they are gone). */
export function liveEmotes(live: LiveEmotes, now: number): LiveEmotes {
  const entries = Object.entries(live);
  const kept = entries.filter(([, e]) => e.expiresAt > now);
  return kept.length === entries.length ? live : Object.fromEntries(kept);
}

/** The earliest expiry, or null without emotes. */
export function nextEmoteExpiry(live: LiveEmotes): number | null {
  const times = Object.values(live).map((e) => e.expiresAt);
  return times.length === 0 ? null : Math.min(...times);
}

/** The emote drawn at a seat; `seq` makes a repeated identical emote pop again; `startedAt` (Date clock) is when it began. */
export type SeatEmote = { emote: Emote; seq: number; startedAt: number };

/** Member id to live emote, for the members in `drawn` (the ones present on the map). */
export function emoteMembers(
  live: LiveEmotes,
  drawn: ReadonlySet<string>,
  now: number,
): Record<string, SeatEmote> {
  const out: Record<string, SeatEmote> = {};
  for (const [memberId, e] of Object.entries(live)) {
    if (e.expiresAt > now && drawn.has(memberId)) {
      out[memberId] = { emote: e.emote, seq: e.seq, startedAt: e.expiresAt - EMOTE_MS };
    }
  }
  return out;
}

/** Seat id to live emote, for members present on the map at a seat of this room. */
export function emoteSeats(
  live: LiveEmotes,
  members: readonly Pick<SeatedMember, "memberId" | "seatId">[],
  seatIds: ReadonlySet<string>,
  now: number,
): Record<string, SeatEmote> {
  const drawn = new Set(members.map((m) => m.memberId));
  return seatKeyed(emoteMembers(live, drawn, now), members, seatIds);
}
