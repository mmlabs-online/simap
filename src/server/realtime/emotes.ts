import "server-only";
import { decideEmoteRate, type EmoteRateDecision } from "@/lib/realtime/emote-rate";
import { EMOTE_MS, type Emote, type EmoteDto } from "@/lib/realtime/emotes";

/**
 * PRE-11: live emotes are kept in this process only (single instance, §8) for about 5 s. No table, no audit row, never
 * logged. Every key starts with the org id (R6).
 */
type Entry = { emote: Emote; seq: number; at: number };

export function createEmoteStore(deps: { now: () => number }) {
  const rooms = new Map<string, Map<string, Entry>>();
  let seq = 0;
  const alive = (e: Entry) => deps.now() - e.at < EMOTE_MS;
  return {
    /** Stores the member's emote, replacing the older one. */
    set(org: string, room: string, memberId: string, emote: Emote): EmoteDto {
      const key = `${org}:${room}`;
      const m = rooms.get(key) ?? new Map<string, Entry>();
      const e: Entry = { emote, seq: ++seq, at: deps.now() };
      m.set(memberId, e);
      rooms.set(key, m);
      return { memberId, emote, seq: e.seq, remainingMs: EMOTE_MS };
    },
    /** The room's live emotes, sorted by member id. */
    list(org: string, room: string): EmoteDto[] {
      const m = rooms.get(`${org}:${room}`);
      if (!m) return [];
      const t = deps.now();
      return [...m]
        .filter(([, e]) => alive(e))
        .map(([memberId, e]) => ({
          memberId,
          emote: e.emote,
          seq: e.seq,
          remainingMs: EMOTE_MS - (t - e.at),
        }))
        .sort((a, b) => (a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0));
    },
    sweepAll(): void {
      for (const [key, m] of [...rooms]) {
        for (const [id, e] of [...m]) if (!alive(e)) m.delete(id);
        if (m.size === 0) rooms.delete(key);
      }
    },
    size: () => rooms.size,
  };
}
export type EmoteStore = ReturnType<typeof createEmoteStore>;

/** Per-member limiter, keyed `org:sub`. Only attempts that pass are recorded. */
export function createEmoteLimiter(deps: { now: () => number }) {
  const hist = new Map<string, number[]>();
  const WINDOW = 60_000;
  return {
    check(org: string, sub: string): EmoteRateDecision {
      const t = deps.now();
      const key = `${org}:${sub}`;
      const recent = (hist.get(key) ?? []).filter((x) => t - x < WINDOW);
      const d = decideEmoteRate(recent, t);
      if (d.ok) {
        recent.push(t);
        hist.set(key, recent);
      } else if (recent.length > 0) hist.set(key, recent);
      return d;
    },
    prune(): void {
      const t = deps.now();
      for (const [k, v] of [...hist]) if (v.every((x) => t - x >= WINDOW)) hist.delete(k);
    },
    size: () => hist.size,
  };
}
export type EmoteLimiter = ReturnType<typeof createEmoteLimiter>;

export type Emotes = { store: EmoteStore; limiter: EmoteLimiter };

declare global {
  var __simapEmotes: Emotes | undefined;
}

/** The per-process emote store and limiter. One unref'd timer sweeps expired entries. */
export function getEmotes(): Emotes {
  if (!globalThis.__simapEmotes) {
    const now = Date.now;
    const store = createEmoteStore({ now });
    const limiter = createEmoteLimiter({ now });
    setInterval(() => {
      store.sweepAll();
      limiter.prune();
    }, 60_000).unref();
    globalThis.__simapEmotes = { store, limiter };
  }
  return globalThis.__simapEmotes;
}
