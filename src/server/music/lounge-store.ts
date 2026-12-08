import "server-only";
import type { LoungeState } from "@/lib/music/lounge";

/**
 * PRE-15: lounge queues live in this process only (OQ-160, D174). No table, no audit row, never logged. Every key
 * starts with the org id (R6). Setting `undefined` removes the key, so an empty queue holds no memory.
 */
export function createLoungeStore() {
  const m = new Map<string, LoungeState>();
  const key = (org: string, room: string) => `${org}:${room}`;
  return {
    get: (org: string, room: string): LoungeState | undefined => m.get(key(org, room)),
    set(org: string, room: string, s: LoungeState | undefined): void {
      if (s === undefined) m.delete(key(org, room));
      else m.set(key(org, room), s);
    },
    /** Removes the state and returns the old one. */
    delete(org: string, room: string): LoungeState | undefined {
      const old = m.get(key(org, room));
      m.delete(key(org, room));
      return old;
    },
    /** Room ids of this org that hold a queue. */
    roomsOfOrg(org: string): string[] {
      const prefix = `${org}:`;
      return [...m.keys()].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
    },
    size: () => m.size,
  };
}
export type LoungeStore = ReturnType<typeof createLoungeStore>;

declare global {
  var __simapLounge: LoungeStore | undefined;
}

/** The per-process store, on its own `globalThis` key so every route bundle shares it. There is no timer. */
export function getLounge(): LoungeStore {
  globalThis.__simapLounge ??= createLoungeStore();
  return globalThis.__simapLounge;
}
