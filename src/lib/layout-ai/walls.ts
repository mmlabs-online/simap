import type { MapItemDto } from "@/lib/map-items/types";
import { footprintOfSpec, type ItemSpecLookup } from "@/lib/sprites/item-spec";
import type { Rotation } from "@/lib/sprites/layout";
import { WALL_RING } from "./frame";
import type { PlanOpening, RoomFrame, WallSide } from "./types";

export type Tile = { x: number; y: number };
export type Fixture = { sprite: string; x: number; y: number; rotation: Rotation };

/** Wall role of the perimeter ring (walls.perimeter, WALL_RING n:2 e:1 s:1 w:1) to the library key that draws it. */
export const WALL_TILES = {
  "corner.nw": "wall.corner.nw",
  top: "wall.top",
  "corner.ne": "wall.corner.ne",
  "corner.nw.face": "wall.corner.nw.face",
  face: "wall.face",
  "corner.ne.face": "wall.corner.ne.face",
  "side.w": "wall.side.w",
  "side.e": "wall.side.e",
  "corner.sw": "wall.corner.sw",
  front: "wall.front",
  "corner.se": "wall.corner.se",
} as const;
export type WallRole = keyof typeof WALL_TILES;

const FALLBACK = "wall.base";

/** Wall keys of visible catalog rows; the brief leaves wall keys out, a missing row counts as hidden. */
export function visibleWallKeys(items: readonly MapItemDto[]): Set<string> {
  const keys: string[] = [...Object.values(WALL_TILES), FALLBACK];
  return new Set(
    items.filter((i) => !i.hidden && keys.includes(i.builtinKey)).map((i) => i.builtinKey),
  );
}

/** The wall tiles in row-major order and the roles left empty (no usable key, not even `wall.base`). */
export function wallRing(
  frame: RoomFrame,
  specs: ItemSpecLookup,
  visible: ReadonlySet<string>,
): { tiles: Fixture[]; missing: WallRole[] } {
  if (!frame.perimeter || !frame.interior) return { tiles: [], missing: [] };
  const { w, h } = frame;
  const roles: { role: WallRole; x: number; y: number }[] = [];
  const add = (role: WallRole, x: number, y: number) => roles.push({ role, x, y });
  const run = (role: WallRole, x0: number, x1: number, y: number) => {
    for (let x = x0; x <= x1; x++) add(role, x, y);
  };
  add("corner.nw", 0, 0);
  run("top", 1, w - 2, 0);
  add("corner.ne", w - 1, 0);
  add("corner.nw.face", 0, 1);
  run("face", 1, w - 2, 1);
  add("corner.ne.face", w - 1, 1);
  for (let y = WALL_RING.n; y <= h - 2; y++) {
    add("side.w", 0, y);
    add("side.e", w - 1, y);
  }
  add("corner.sw", 0, h - 1);
  run("front", 1, w - 2, h - 1);
  add("corner.se", w - 1, h - 1);

  const usable = (key: string) => {
    const spec = specs(key);
    return visible.has(key) && spec !== null && spec.w === 1 && spec.h === 1;
  };
  const keyOf = (role: WallRole) =>
    usable(WALL_TILES[role]) ? WALL_TILES[role] : usable(FALLBACK) ? FALLBACK : null;
  const missing = (Object.keys(WALL_TILES) as WallRole[]).filter((r) => keyOf(r) === null);
  const tiles = roles
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .flatMap(({ role, x, y }) => {
      const sprite = keyOf(role);
      return sprite === null ? [] : [{ sprite, x, y, rotation: 0 as Rotation }];
    });
  return { tiles, missing };
}

const DOOR_ROTATION: Record<WallSide, Rotation> = { n: 180, e: 90, s: 0, w: 270 };

export type OpeningFit =
  | { ok: true; fixture: Fixture; tiles: Tile[]; reserved: Tile[] }
  | { ok: false; code: "opening_too_deep" | "bad_facing" | "not_in_palette" };

const tilesOf = (x: number, y: number, w: number, h: number): Tile[] => {
  const out: Tile[] = [];
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push({ x: x + dx, y: y + dy });
  return out;
};

/**
 * Where a door or window goes. `offset` is the absolute tile along the wall (n/s: x, e/w: y), as `parsePlan` checks it.
 * A door is flush with the wall's outer edge, may reach one tile past the wall into the room and reserves the
 * interior tiles it covers plus the walk entry tile; a window sits on the wall's inner edge and must fit its thickness.
 */
export function placeOpening(
  op: PlanOpening,
  role: "door" | "window",
  frame: RoomFrame,
  specs: ItemSpecLookup,
): OpeningFit {
  const spec = specs(op.item);
  if (!spec) return { ok: false, code: "not_in_palette" };
  const rotation = role === "door" ? DOOR_ROTATION[op.wall] : 0;
  if (!spec.rotations.includes(rotation)) return { ok: false, code: "bad_facing" };
  const [fw, fh] = footprintOfSpec(spec, rotation);
  const side = op.wall;
  const across = side === "e" || side === "w" ? fw : fh;
  if (across > WALL_RING[side] + (role === "door" ? 1 : 0)) {
    return { ok: false, code: "opening_too_deep" };
  }
  const door = role === "door";
  const o = op.offset;
  const at: Record<WallSide, Tile> = {
    n: { x: o, y: door ? 0 : WALL_RING.n - fh },
    s: { x: o, y: door ? frame.h - fh : frame.h - WALL_RING.s },
    e: { x: door ? frame.w - fw : frame.w - WALL_RING.e, y: o },
    w: { x: door ? 0 : WALL_RING.w - fw, y: o },
  };
  const { x, y } = at[side];
  const tiles = tilesOf(x, y, fw, fh);
  const fixture = { sprite: op.item, x, y, rotation };
  if (!door || !frame.interior) return { ok: true, fixture, tiles, reserved: [] };
  const inside = frame.interior;
  const within = (t: Tile) =>
    t.x >= inside.x && t.y >= inside.y && t.x < inside.x + inside.w && t.y < inside.y + inside.h;
  const entry: Record<WallSide, (t: Tile) => Tile | null> = {
    n: (t) => (t.y === y + fh - 1 ? { x: t.x, y: t.y + 1 } : null),
    s: (t) => (t.y === y ? { x: t.x, y: t.y - 1 } : null),
    e: (t) => (t.x === x ? { x: t.x - 1, y: t.y } : null),
    w: (t) => (t.x === x + fw - 1 ? { x: t.x + 1, y: t.y } : null),
  };
  const entries = tiles.flatMap((t) => entry[side](t) ?? []);
  return {
    ok: true,
    fixture,
    tiles,
    reserved: [...tiles.filter(within), ...entries.filter(within)],
  };
}
