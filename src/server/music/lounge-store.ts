import "server-only";
import { randomUUID } from "node:crypto";
import type { LoungeState } from "@/lib/music/lounge";

/**
 * PRE-15: lounge queues live in this process only (OQ-160, D174). No table, no audit row, never logged. Every key
 * starts with the org id (R6). Setting `undefined` removes the key, so an empty queue holds no memory.
 */
export function createLoungeStore() {
  const m = new Map<string, LoungeState>();
  const key = (org: string, room: string) => `${org}:${room}`;
  // Open upload reservations (SIM-185): a queue slot held while a member's file goes to Drive. Not queue state.
  const held = new Map<string, Map<string, string>>();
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
    /** Holds a queue slot for `memberId`; returns the reservation id. */
    reserve(org: string, room: string, memberId: string): string {
      const id = randomUUID();
      const k = key(org, room);
      const room_ = held.get(k) ?? new Map<string, string>();
      room_.set(id, memberId);
      held.set(k, room_);
      return id;
    },
    /** Idempotent. */
    release(org: string, room: string, id: string): void {
      const k = key(org, room);
      const room_ = held.get(k);
      if (!room_) return;
      room_.delete(id);
      if (room_.size === 0) held.delete(k);
    },
    /** Member ids of the open reservations of this room, one per reservation. */
    reserved: (org: string, room: string): string[] => [
      ...(held.get(key(org, room))?.values() ?? []),
    ],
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
