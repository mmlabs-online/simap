import type { RoomLayout, Rotation } from "./layout";
import { STANDARD_SEAT_SHAPE, type SeatShape } from "@/lib/seat-sets/shape";
import { ROTATION_TO_DIR } from "./frame-key";
import { footprintOfSpec, type ItemSpecLookup } from "./item-spec";
import { seatParts } from "./seat-parts";
import { sitSpotsOf, type SitSpot } from "./sit-spots";
import type { Direction } from "./types";
import { footprintBlocks } from "./xidach";

export type Tile = { x: number; y: number };

/** The tile grid a character walks on (PRE-07): blocked tiles follow the LAY-01 rules, chairs are the goals. */
export type WalkGrid = {
  w: number;
  h: number;
  /** One byte per tile, row-major; 1 = a blocking item or a door. */
  blocked: Uint8Array;
  /** Free in-room tiles 4-adjacent to a door, in row-major order. */
  entries: Tile[];
  /** Per seat id: the chair tile and its frame key. Only seats that draw a chair. */
  chairs: Record<string, Tile & { key: string }>;
  /** Per seat id: the tile a person walks to and the way they face (the chair tile, or a desk-only seat's standing tile). */
  spots: Record<string, Tile & { dir: Direction; pose: "sit" | "stand" }>;
  /** One byte per tile, row-major; 1 = a tile a person may walk across: in the room, not blocked, not a seat spot. */
  free: Uint8Array;
  /** Sit and standing spots by tile key "x,y" (they block walking through; they are walk destinations). */
  sitSpots: Record<string, SitSpot>;
};

export type DoorPath =
  | { ok: true; path: Tile[] }
  | { ok: false; reason: "no_door" | "unreachable" | "no_chair" };

/** Neighbour order is fixed (north, west, east, south) so a path never changes between renders. */
const STEPS: readonly (readonly [number, number])[] = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
];

const inRoom = (grid: { w: number; h: number }, x: number, y: number) =>
  x >= 0 && y >= 0 && x < grid.w && y < grid.h;

/**
 * Blocked tiles, door entry tiles and chair tiles of a layout. Size, blocking and rotations come from `specs` (the
 * org catalog first, like the validator); an item without a spec or with a rotation it refuses is skipped.
 */
export function walkGrid(
  layout: RoomLayout,
  specs: ItemSpecLookup,
  shapes: Readonly<Record<string, SeatShape>> = {},
): WalkGrid {
  const { w, h } = layout;
  const blocked = new Uint8Array(w * h);
  const chairs: WalkGrid["chairs"] = {};
  const spots: WalkGrid["spots"] = {};
  const sitSpots: WalkGrid["sitSpots"] = {};
  const doorTiles: Tile[] = [];

  const fill = (x: number, y: number, fw: number, fd: number, into?: Tile[], sprite = "") => {
    for (let dy = 0; dy < fd; dy++) {
      for (let dx = 0; dx < fw; dx++) {
        // The large xì dách set has open floor inside its footprint (GAM-13).
        if (!inRoom({ w, h }, x + dx, y + dy) || !footprintBlocks(sprite, dx, dy)) continue;
        blocked[(y + dy) * w + x + dx] = 1;
        into?.push({ x: x + dx, y: y + dy });
      }
    }
  };

  for (const fx of layout.fixtures) {
    const spec = specs(fx.sprite);
    if (spec === null || !spec.rotations.includes(fx.rotation)) continue;
    const fp = footprintOfSpec(spec, fx.rotation);
    const isDoor = fx.sprite === "door";
    if (spec.blocks || isDoor) {
      fill(fx.x, fx.y, fp[0], fp[1], isDoor ? doorTiles : undefined, fx.sprite);
    }
    for (const s of sitSpotsOf(spec.libraryKey, fx.x, fx.y, fp[0], fp[1], fx.rotation)) {
      if (!inRoom({ w, h }, s.x, s.y)) continue;
      sitSpots[`${s.x},${s.y}`] = s;
      blocked[s.y * w + s.x] = 1;
    }
  }
  for (const seat of layout.seats) {
    const spec = specs(seat.sprite);
    if (spec === null || !spec.rotations.includes(seat.rotation)) continue;
    const fp = footprintOfSpec(spec, seat.rotation);
    const dir = ROTATION_TO_DIR[seat.rotation as Rotation];
    const parts = seatParts(seat, shapes[seat.id] ?? STANDARD_SEAT_SHAPE, fp, dir);
    if (spec.blocks && parts.desk) fill(seat.x, seat.y, fp[0], fp[1]);
    if (!inRoom({ w, h }, parts.spot.x, parts.spot.y)) continue;
    spots[seat.id] = {
      x: parts.spot.x,
      y: parts.spot.y,
      dir: parts.spot.dir,
      pose: parts.spot.pose,
    };
    if (parts.chair) chairs[seat.id] = { x: parts.spot.x, y: parts.spot.y, key: parts.chair.key };
  }

  const seen = new Set<number>();
  for (const d of doorTiles) {
    for (const [dx, dy] of STEPS) {
      const x = d.x + dx;
      const y = d.y + dy;
      if (inRoom({ w, h }, x, y) && !blocked[y * w + x]) seen.add(y * w + x);
    }
  }
  const entries = [...seen].sort((a, b) => a - b).map((i) => ({ x: i % w, y: Math.floor(i / w) }));
  const free = new Uint8Array(w * h);
  for (let i = 0; i < free.length; i++) free[i] = blocked[i] ? 0 : 1;
  for (const s of Object.values(spots)) free[s.y * w + s.x] = 0;
  return { w, h, blocked, entries, chairs, spots, free, sitSpots };
}

/** Shortest 4-neighbour path from the nearest start to the goal (both included), or null. The goal is always allowed. */
export function findPath(
  grid: Pick<WalkGrid, "w" | "h" | "blocked">,
  starts: readonly Tile[],
  goal: Tile,
): Tile[] | null {
  if (!inRoom(grid, goal.x, goal.y)) return null;
  const idx = (t: Tile) => t.y * grid.w + t.x;
  const from = new Int32Array(grid.w * grid.h).fill(-2);
  const queue: number[] = [];
  for (const s of starts) {
    if (!inRoom(grid, s.x, s.y) || from[idx(s)] !== -2) continue;
    from[idx(s)] = -1;
    queue.push(idx(s));
  }
  const target = idx(goal);
  for (let head = 0; head < queue.length && from[target] === -2; head++) {
    const cur = queue[head];
    const cx = cur % grid.w;
    const cy = Math.floor(cur / grid.w);
    for (const [dx, dy] of STEPS) {
      const x = cx + dx;
      const y = cy + dy;
      if (!inRoom(grid, x, y)) continue;
      const next = y * grid.w + x;
      if (from[next] !== -2 || (grid.blocked[next] && next !== target)) continue;
      from[next] = cur;
      queue.push(next);
    }
  }
  if (from[target] === -2) return null;
  const path: Tile[] = [];
  for (let i = target; i !== -1; i = from[i])
    path.push({ x: i % grid.w, y: Math.floor(i / grid.w) });
  return path.reverse();
}

/** The walk-in path of a seat: from the nearest door entry tile to its chair. */
export function pathFromDoor(grid: WalkGrid, seatId: string): DoorPath {
  const spot = grid.spots[seatId];
  if (!spot) return { ok: false, reason: "no_chair" };
  if (grid.entries.length === 0) return { ok: false, reason: "no_door" };
  const path = findPath(grid, grid.entries, spot);
  return path ? { ok: true, path } : { ok: false, reason: "unreachable" };
}

/** Who is walking: their own seat (its spot is allowed) and the sit-spot tile keys "x,y" other members hold. */
export type WalkWho = { ownSeatId?: string | null; takenSitSpots?: ReadonlySet<string> };

export type WalkTarget =
  | { ok: true; kind: "free" | "sit" | "own_seat"; dir?: Direction; pose?: "sit" | "stand" }
  | { ok: false; reason: "out_of_bounds" | "blocked" | "seat" | "taken" };

/** Whether a person may walk to a tile: a free tile, a free sit spot or their own seat spot (LAY-01, PRE-09). */
export function walkTarget(grid: WalkGrid, dest: Tile, who: WalkWho = {}): WalkTarget {
  if (!inRoom(grid, dest.x, dest.y)) return { ok: false, reason: "out_of_bounds" };
  const own = who.ownSeatId ? grid.spots[who.ownSeatId] : undefined;
  if (own && own.x === dest.x && own.y === dest.y)
    return { ok: true, kind: "own_seat", dir: own.dir, pose: own.pose };
  if (Object.values(grid.spots).some((s) => s.x === dest.x && s.y === dest.y))
    return { ok: false, reason: "seat" };
  const sit = grid.sitSpots[`${dest.x},${dest.y}`];
  if (sit) {
    if (who.takenSitSpots?.has(`${dest.x},${dest.y}`)) return { ok: false, reason: "taken" };
    return { ok: true, kind: "sit", dir: sit.dir, pose: sit.pose ?? "sit" };
  }
  if (grid.free[dest.y * grid.w + dest.x]) return { ok: true, kind: "free" };
  return { ok: false, reason: "blocked" };
}

/**
 * Path to a destination that `walkTarget` allows. Only free tiles are crossed; the goal (a sit spot or the own seat)
 * is reached as the last step only. Starts are always allowed, so a person can leave a seat.
 */
export function pathTo(
  grid: WalkGrid,
  starts: readonly Tile[],
  dest: Tile,
  who: WalkWho = {},
):
  | { path: Tile[]; target: Extract<WalkTarget, { ok: true }> }
  | { path: null; reason: Extract<WalkTarget, { ok: false }>["reason"] | "unreachable" } {
  const target = walkTarget(grid, dest, who);
  if (!target.ok) return { path: null, reason: target.reason };
  const walls = new Uint8Array(grid.free.length);
  for (let i = 0; i < walls.length; i++) walls[i] = grid.free[i] ? 0 : 1;
  const path = findPath({ w: grid.w, h: grid.h, blocked: walls }, starts, dest);
  return path ? { path, target } : { path: null, reason: "unreachable" };
}
