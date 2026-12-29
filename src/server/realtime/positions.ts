import "server-only";
import type { PresenceStamp } from "@/lib/presence/stamp";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { decideMoveRate, type MoveRateDecision } from "@/lib/realtime/position-rate";
import type { WalkGrid } from "@/lib/sprites/walk-path";

/**
 * PRE-09: room positions live in this process only (single instance, §8). No table, no audit row, never logged.
 * Every key starts with the org id (R6).
 */
export type PositionEntry = {
  memberId: string;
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
  presence: PresenceStamp;
  /** Epoch ms, server clock. */
  updatedAt: number;
  /** Epoch ms since when this member holds this tile (PRE-17 *Holding a spot*). Never returned or logged. */
  heldSince: number;
  /** A sitter on a xì dách chair: which chair, and when the round that gave it was opened (epoch ms). GAM-16. */
  chair?: { index: number; openedAt: number };
};

export type PositionStoreDeps = {
  now: () => number;
};

export function createPositionStore(deps: PositionStoreDeps) {
  const { now } = deps;
  /** `org:room` -> memberId -> entry */
  const rooms = new Map<string, Map<string, PositionEntry>>();
  /** `org:member` -> room id: at most one position per member. */
  const where = new Map<string, string>();

  /** A position lives until a clear rule (PRE-09); an earlier work date counts as cleared. */
  const alive = (e: PositionEntry, today: string): boolean => e.workDate >= today;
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
      if (alive(e, today())) return e;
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
        if (alive(e, t)) out.push(e);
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
        for (const e of [...m.values()]) if (!alive(e, t)) drop(org, room, e.memberId);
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
 * The per-process positions, limiter and grid cache. One unref'd timer sweeps entries of an earlier work date.
 */
export function getPositions(): Positions {
  if (!globalThis.__simapPositions) {
    const now = Date.now;
    const store = createPositionStore({ now });
    const limiter = createMoveLimiter({ now });
    setInterval(() => {
      store.sweepAll();
      limiter.prune();
    }, 60_000).unref();
    globalThis.__simapPositions = { store, limiter, grids: createGridCache() };
  }
  return globalThis.__simapPositions;
}
