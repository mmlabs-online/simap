import "server-only";
import { msUntilNextWorkDate } from "@/lib/presence/work-date";
import type { MemberSignalKind, RoomSignalKind } from "@/lib/realtime/signal";
import { parseMemberSignal } from "@/lib/validate/member-signal";
import { parseRoomSignal } from "@/lib/validate/room-signal";

export type Subscriber = {
  send(kind: RoomSignalKind): void;
  /** Called by `closeAll`; must be safe to call more than once. */
  close(): void;
};

export type MemberSubscriber = {
  send(kind: MemberSignalKind): void;
  /** Called by `closeAll`; must be safe to call more than once. */
  close(): void;
};

type Timer = unknown;
type Entry<K extends string = RoomSignalKind> = {
  sub: { send(kind: K): void; close(): void };
  key: string;
  pending: Set<K>;
  timer: Timer | null;
  /** Room entries only: the per-caller count key. */
  callerKey?: string;
};

export type HubDeps = {
  setTimer: (fn: () => void, ms: number) => Timer;
  clearTimer: (t: Timer) => void;
  now: () => number;
  /** Signals of one kind to one subscriber within this window collapse into one. */
  mergeMs?: number;
  /** Open subscribers per process (A8). */
  cap?: number;
  /** Open member subscribers per process, counted apart from `cap` (SIM-093.4). */
  memberCap?: number;
  /** Open streams per caller: per `org:member` for members, per `org:room:caller` for rooms (SIM-122). */
  perCallerCap?: number;
  /** How long a caller's last-closed time is kept (PRE-09 liveness); default 5 minutes. */
  closedKeepMs?: number;
};

/** In-process fan-out of room signals, keyed `org:room` (R6). Holds no row data (D93). */
export function createHub(deps: HubDeps) {
  const {
    setTimer,
    clearTimer,
    now,
    mergeMs = 250,
    cap = 500,
    memberCap = 500,
    perCallerCap = 8,
    closedKeepMs = 300_000,
  } = deps;
  const rooms = new Map<string, Set<Entry>>();
  const members = new Map<string, Set<Entry<MemberSignalKind>>>();
  const callers = new Map<string, number>();
  /** `org:room:caller` -> when the caller's last room stream closed (PRE-09, OQ-120). */
  const closed = new Map<string, number>();
  let count = 0;
  let memberCount = 0;
  let midnight: Timer | null = null;

  const flush = <K extends string>(e: Entry<K>) => {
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

  const queue = <K extends string>(e: Entry<K>, kind: K) => {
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

  const removeMember = (e: Entry<MemberSignalKind>) => {
    const set = members.get(e.key);
    if (!set || !set.delete(e)) return;
    if (set.size === 0) members.delete(e.key);
    memberCount--;
    if (e.timer !== null) clearTimer(e.timer);
    e.timer = null;
  };

  const markClosed = (callerKey: string) => {
    const t = now();
    closed.set(callerKey, t);
    if (closed.size > 256) {
      for (const [k, at] of closed) if (t - at > closedKeepMs) closed.delete(k);
    }
  };

  const remove = (e: Entry) => {
    const set = rooms.get(e.key);
    if (!set || !set.delete(e)) return;
    if (set.size === 0) rooms.delete(e.key);
    count--;
    if (e.callerKey !== undefined) {
      const n = (callers.get(e.callerKey) ?? 0) - 1;
      if (n <= 0) {
        callers.delete(e.callerKey);
        markClosed(e.callerKey);
      } else callers.set(e.callerKey, n);
    }
    if (e.timer !== null) clearTimer(e.timer);
    e.timer = null;
    if (count === 0) disarm();
  };

  return {
    /** Returns an idempotent unsubscribe, or null at the per-caller cap or the process cap. `caller` is the verified token sub. */
    subscribe(org: string, room: string, caller: string, sub: Subscriber): (() => void) | null {
      const callerKey = `${org}:${room}:${caller}`;
      if ((callers.get(callerKey) ?? 0) >= perCallerCap) return null;
      if (count >= cap) return null;
      const e: Entry = { sub, key: `${org}:${room}`, pending: new Set(), timer: null, callerKey };
      callers.set(callerKey, (callers.get(callerKey) ?? 0) + 1);
      closed.delete(callerKey);
      let set = rooms.get(e.key);
      if (!set) rooms.set(e.key, (set = new Set()));
      set.add(e);
      count++;
      arm();
      return () => remove(e);
    },

    /** Returns an idempotent unsubscribe, or null at the member cap. Keyed `org:member` (R6). */
    subscribeMember(org: string, member: string, sub: MemberSubscriber): (() => void) | null {
      if ((members.get(`${org}:${member}`)?.size ?? 0) >= perCallerCap) return null;
      if (memberCount >= memberCap) return null;
      const e: Entry<MemberSignalKind> = {
        sub,
        key: `${org}:${member}`,
        pending: new Set(),
        timer: null,
      };
      let set = members.get(e.key);
      if (!set) members.set(e.key, (set = new Set()));
      set.add(e);
      memberCount++;
      return () => removeMember(e);
    },

    /** Routes one member NOTIFY payload to the subscribers of its org and member; malformed payloads are dropped. */
    deliverMember(payload: string): void {
      const s = parseMemberSignal(payload);
      if (!s) return;
      const set = members.get(`${s.org}:${s.member}`);
      if (!set) return;
      for (const e of set) queue(e, s.kind);
    },

    /** Routes one NOTIFY payload to the subscribers of its org and room; malformed payloads are dropped. */
    deliver(payload: string): void {
      const s = parseRoomSignal(payload);
      if (!s) return;
      const set = rooms.get(`${s.org}:${s.room}`);
      if (!set) return;
      for (const e of set) queue(e, s.kind);
    },

    /** Routes a signal raised in this process (no NOTIFY, no parsing); org and room come from a verified scope. */
    deliverLocal(org: string, room: string, kind: RoomSignalKind): void {
      const set = rooms.get(`${org}:${room}`);
      if (!set) return;
      for (const e of set) queue(e, kind);
    },

    /** Closes every subscriber (listener lost) and forgets them. */
    closeAll(): void {
      const all: Array<Entry<RoomSignalKind> | Entry<MemberSignalKind>> = [
        ...[...rooms.values()].flatMap((set) => [...set]),
        ...[...members.values()].flatMap((set) => [...set]),
      ];
      for (const e of all) {
        if (e.timer !== null) clearTimer(e.timer);
        e.timer = null;
      }
      for (const k of callers.keys()) markClosed(k);
      rooms.clear();
      members.clear();
      callers.clear();
      count = 0;
      memberCount = 0;
      disarm();
      for (const e of all) {
        try {
          e.sub.close();
        } catch {
          // already closed
        }
      }
    },

    /** Whether the caller has an open stream for the room, and when the last one closed (null: none seen). */
    callerStreams(
      org: string,
      room: string,
      caller: string,
    ): { open: boolean; closedAt: number | null } {
      const k = `${org}:${room}:${caller}`;
      return { open: (callers.get(k) ?? 0) > 0, closedAt: closed.get(k) ?? null };
    },

    size: () => count + memberCount,
  };
}

export type Hub = ReturnType<typeof createHub>;
