import "server-only";
import { msUntilNextWorkDate } from "@/lib/presence/work-date";
import type { RoomSignalKind } from "@/lib/realtime/signal";
import { parseRoomSignal } from "@/lib/validate/room-signal";

export type Subscriber = {
  send(kind: RoomSignalKind): void;
  /** Called by `closeAll`; must be safe to call more than once. */
  close(): void;
};

type Timer = unknown;
type Entry = { sub: Subscriber; key: string; pending: Set<RoomSignalKind>; timer: Timer | null };

export type HubDeps = {
  setTimer: (fn: () => void, ms: number) => Timer;
  clearTimer: (t: Timer) => void;
  now: () => number;
  /** Signals of one kind to one subscriber within this window collapse into one. */
  mergeMs?: number;
  /** Open subscribers per process (A8). */
  cap?: number;
};

/** In-process fan-out of room signals, keyed `org:room` (R6). Holds no row data (D93). */
export function createHub(deps: HubDeps) {
  const { setTimer, clearTimer, now, mergeMs = 250, cap = 500 } = deps;
  const rooms = new Map<string, Set<Entry>>();
  let count = 0;
  let midnight: Timer | null = null;

  const flush = (e: Entry) => {
    e.timer = null;
    const kinds = [...e.pending];
    e.pending.clear();
    for (const k of kinds) {
      try {
        e.sub.send(k);
      } catch {
        // the subscriber owns its own cleanup
      }
    }
  };

  const queue = (e: Entry, kind: RoomSignalKind) => {
    e.pending.add(kind);
    if (e.timer === null) e.timer = setTimer(() => flush(e), mergeMs);
  };

  const disarm = () => {
    if (midnight !== null) clearTimer(midnight);
    midnight = null;
  };

  // D79: end of day is not a write, so one presence signal goes to every open stream at UTC+7 midnight.
  const arm = () => {
    if (midnight !== null || count === 0) return;
    midnight = setTimer(
      () => {
        midnight = null;
        for (const set of rooms.values()) for (const e of [...set]) queue(e, "presence");
        arm();
      },
      msUntilNextWorkDate(new Date(now())),
    );
  };

  const remove = (e: Entry) => {
    const set = rooms.get(e.key);
    if (!set || !set.delete(e)) return;
    if (set.size === 0) rooms.delete(e.key);
    count--;
    if (e.timer !== null) clearTimer(e.timer);
    e.timer = null;
    if (count === 0) disarm();
  };

  return {
    /** Returns an idempotent unsubscribe, or null at the cap. */
    subscribe(org: string, room: string, sub: Subscriber): (() => void) | null {
      if (count >= cap) return null;
      const e: Entry = { sub, key: `${org}:${room}`, pending: new Set(), timer: null };
      let set = rooms.get(e.key);
      if (!set) rooms.set(e.key, (set = new Set()));
      set.add(e);
      count++;
      arm();
      return () => remove(e);
    },

    /** Routes one NOTIFY payload to the subscribers of its org and room; malformed payloads are dropped. */
    deliver(payload: string): void {
      const s = parseRoomSignal(payload);
      if (!s) return;
      const set = rooms.get(`${s.org}:${s.room}`);
      if (!set) return;
      for (const e of set) queue(e, s.kind);
    },

    /** Closes every subscriber (listener lost) and forgets them. */
    closeAll(): void {
      const all = [...rooms.values()].flatMap((set) => [...set]);
      for (const e of all) {
        if (e.timer !== null) clearTimer(e.timer);
        e.timer = null;
      }
      rooms.clear();
      count = 0;
      disarm();
      for (const e of all) {
        try {
          e.sub.close();
        } catch {
          // already closed
        }
      }
    },

    size: () => count,
  };
}

export type Hub = ReturnType<typeof createHub>;
