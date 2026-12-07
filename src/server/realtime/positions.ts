import "server-only";
import { workDateUtc7 } from "@/lib/presence/work-date";
import {
  decideMoveRate,
  POSITION_LIMITS,
  type MoveRateDecision,
} from "@/lib/realtime/position-rate";
import type { WalkGrid } from "@/lib/sprites/walk-path";

/**
 * PRE-09: room positions live in this process only (single instance, §8). No table, no audit row, never logged.
 * Every key starts with the org id (R6).
 */
export type PositionEntry = {
  memberId: string;
  /** Only for the hub liveness lookup; never returned. */
  sub: string;
  x: number;
  y: number;
  /** The destination is a sit spot. */
  sit: boolean;
  /** UTC+7 work date at write. */
  workDate: string;
  layoutVersion: number;
  /** The grid cache key (layout version + seat/seat-set/map-item stamp) the entry was validated against. */
  gridKey: string;
  /** The active presence row at write; a different row means the position is stale. */
  presence: { id: string; seatId: string; checkedInAt: string };
  /** Epoch ms, server clock. */
  updatedAt: number;
};

export type StreamState = { open: boolean; closedAt: number | null };

export type PositionStoreDeps = {
  now: () => number;
  streams: (org: string, room: string, sub: string) => StreamState;
  graceMs?: number;
};

export function createPositionStore(deps: PositionStoreDeps) {
  const { now, streams, graceMs = POSITION_LIMITS.graceMs } = deps;
  /** `org:room` -> memberId -> entry */
  const rooms = new Map<string, Map<string, PositionEntry>>();
  /** `org:member` -> room id: at most one position per member. */
  const where = new Map<string, string>();

  const alive = (org: string, room: string, e: PositionEntry, today: string): boolean => {
    if (e.workDate < today) return false;
    const s = streams(org, room, e.sub);
    if (s.open) return true;
    return now() - Math.max(s.closedAt ?? -Infinity, e.updatedAt) < graceMs;
  };
  const today = () => workDateUtc7(new Date(now()));

  const drop = (org: string, room: string, memberId: string) => {
    const key = `${org}:${room}`;
    const m = rooms.get(key);
    if (m?.delete(memberId) && m.size === 0) rooms.delete(key);
    if (where.get(`${org}:${memberId}`) === room) where.delete(`${org}:${memberId}`);
  };

  return {
    get(org: string, room: string, memberId: string): PositionEntry | null {
      const e = rooms.get(`${org}:${room}`)?.get(memberId);
      if (!e) return null;
      if (alive(org, room, e, today())) return e;
      drop(org, room, memberId);
      return null;
    },

    /** Stores the entry and removes the member's entry in any other room of the org. */
    set(org: string, room: string, entry: PositionEntry): void {
      const prev = where.get(`${org}:${entry.memberId}`);
      if (prev !== undefined && prev !== room) drop(org, prev, entry.memberId);
      let m = rooms.get(`${org}:${room}`);
      if (!m) rooms.set(`${org}:${room}`, (m = new Map()));
      m.set(entry.memberId, entry);
      where.set(`${org}:${entry.memberId}`, room);
    },

    clear(org: string, room: string, memberId: string): void {
      drop(org, room, memberId);
    },

    /** The live entries of a room; dead ones are dropped on the way. */
    list(org: string, room: string): PositionEntry[] {
      const m = rooms.get(`${org}:${room}`);
      if (!m) return [];
      const t = today();
      const out: PositionEntry[] = [];
      for (const e of [...m.values()]) {
        if (alive(org, room, e, t)) out.push(e);
        else drop(org, room, e.memberId);
      }
      return out;
    },

    clearRoom(org: string, room: string): void {
      for (const id of [...(rooms.get(`${org}:${room}`)?.keys() ?? [])]) drop(org, room, id);
    },

    sweepAll(): void {
      const t = today();
      for (const [key, m] of [...rooms]) {
        const i = key.indexOf(":");
        const org = key.slice(0, i);
        const room = key.slice(i + 1);
        for (const e of [...m.values()]) if (!alive(org, room, e, t)) drop(org, room, e.memberId);
      }
    },

    size: () => where.size,
  };
}
export type PositionStore = ReturnType<typeof createPositionStore>;

/** Per-member write limiter (OQ-125), keyed `org:sub`. Only attempts that pass are recorded. */
export function createMoveLimiter(deps: { now: () => number }) {
  const hist = new Map<string, number[]>();
  const WINDOW = 10_000;
  return {
    check(org: string, sub: string): MoveRateDecision {
      const t = deps.now();
      const key = `${org}:${sub}`;
      const recent = (hist.get(key) ?? []).filter((x) => t - x < WINDOW);
      const d = decideMoveRate(recent, t);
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
export type MoveLimiter = ReturnType<typeof createMoveLimiter>;

/** Walk grids by `org:room` at one grid key (layout version + stamp); the oldest is evicted past `max`. */
export function createGridCache(max = 256) {
  const m = new Map<string, { gridKey: string; grid: WalkGrid }>();
  return {
    get(org: string, room: string, gridKey: string): WalkGrid | null {
      const e = m.get(`${org}:${room}`);
      return e && e.gridKey === gridKey ? e.grid : null;
    },
    set(org: string, room: string, gridKey: string, grid: WalkGrid): void {
      const key = `${org}:${room}`;
      m.delete(key);
      m.set(key, { gridKey, grid });
      while (m.size > max) m.delete(m.keys().next().value as string);
    },
    size: () => m.size,
  };
}
export type GridCache = ReturnType<typeof createGridCache>;

export type Positions = { store: PositionStore; limiter: MoveLimiter; grids: GridCache };

declare global {
  var __simapPositions: Positions | undefined;
}

/**
 * The per-process positions, limiter and grid cache. Reads the hub only if it already exists (it never creates the
 * listener). One unref'd timer sweeps dead entries.
 */
export function getPositions(): Positions {
  if (!globalThis.__simapPositions) {
    const now = Date.now;
    const store = createPositionStore({
      now,
      streams: (org, room, sub) =>
        globalThis.__simapRealtime?.hub.callerStreams(org, room, sub) ?? {
          open: false,
          closedAt: null,
        },
    });
    const limiter = createMoveLimiter({ now });
    setInterval(() => {
      store.sweepAll();
      limiter.prune();
    }, 60_000).unref();
    globalThis.__simapPositions = { store, limiter, grids: createGridCache() };
  }
  return globalThis.__simapPositions;
}
