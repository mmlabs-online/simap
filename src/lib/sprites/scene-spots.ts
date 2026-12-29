/**
 * The places of a scene item (PRE-17): the area that counts as the scene and which place a member asks for. Pure code.
 */
import type { ItemSpecLookup } from "./item-spec";
import type { Placement } from "./layout";
import { currentTile, type Motion } from "./move";
import { TILE } from "./placement";
import { isSceneKey } from "./scene";
import { pathTo, type Tile, type WalkGrid } from "./walk-path";

/** The scene art reaches 64 px above its footprint (style guide §8). */
export const SCENE_HEADROOM = 64;

/** The placed scene: its library key and the area of its picture, backdrop included, in room px. */
export type Scene = { key: string; x: number; y: number; w: number; h: number };

export function sceneOf(fixtures: readonly Placement[], specs: ItemSpecLookup): Scene | null {
  for (const f of fixtures) {
    const spec = specs(f.sprite);
    const key = spec?.libraryKey;
    if (!spec || !key || !isSceneKey(key)) continue;
    const [fw, fh] = f.rotation === 90 || f.rotation === 270 ? [spec.h, spec.w] : [spec.w, spec.h];
    const y = Math.max(0, f.y * TILE - SCENE_HEADROOM);
    return { key, x: f.x * TILE, y, w: fw * TILE, h: (f.y + fh) * TILE - y };
  }
  return null;
}

export const inScene = (s: Scene, t: Tile): boolean =>
  t.x * TILE >= s.x && t.x * TILE < s.x + s.w && t.y * TILE >= s.y && t.y * TILE < s.y + s.h;

/** The scene's places, leftmost first. */
export const scenePlaces = (grid: WalkGrid): Tile[] =>
  Object.values(grid.sitSpots)
    .filter((s) => s.scene)
    .map((s) => ({ x: s.x, y: s.y }))
    .sort((a, b) => a.x - b.x || a.y - b.y);

export const isScenePlace = (grid: WalkGrid, t: Tile): boolean =>
  grid.sitSpots[`${t.x},${t.y}`]?.scene === true;

/** The scene place the character stands or sits on, or is walking to; null otherwise. */
export function sceneSpotOf(motion: Motion | null, grid: WalkGrid): Tile | null {
  if (motion?.rest.kind !== "sit" || motion.walk?.mode === "out") return null;
  return isScenePlace(grid, motion.rest.tile) ? motion.rest.tile : null;
}

/** `any`: "this place, or any place of the scene" (the server chooses). */
export type SceneAsk =
  | { kind: "none" }
  | { kind: "unreachable"; tile: Tile }
  | { kind: "ask"; tile: Tile; any: boolean };

const same = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;

/**
 * What a click on the scene (`clicked`: the tile) or its keyboard control (`clicked` null) asks for. A member already in
 * the scene only moves to another free place. Else: the clicked free place, else the free place with the shortest path
 * (ties: the leftmost), else the nearest place at all with `any`. `refused`: the place just refused; asks with `any`.
 */
export function sceneAsk(a: {
  grid: WalkGrid;
  motion: Motion;
  now: number;
  ownSeatId: string | null;
  taken?: ReadonlySet<string>;
  clicked: Tile | null;
  refused?: Tile;
}): SceneAsk {
  const { grid, clicked, refused } = a;
  const places = scenePlaces(grid);
  const from = currentTile(a.motion, grid, a.now);
  if (places.length === 0 || !from) return { kind: "none" };
  const length = (t: Tile) =>
    pathTo(grid, [from], t, { ownSeatId: a.ownSeatId }).path?.length ?? null;
  const free = (t: Tile) =>
    !a.taken?.has(`${t.x},${t.y}`) && !(refused && same(refused, t)) && length(t) !== null;
  const on = sceneSpotOf(a.motion, grid);
  const chosen = clicked && places.find((p) => same(p, clicked));
  if (on && !refused) {
    return chosen && !same(chosen, on) && free(chosen)
      ? { kind: "ask", tile: chosen, any: false }
      : { kind: "none" };
  }
  const nearest = (list: Tile[]) =>
    list
      .map((tile) => ({ tile, n: length(tile) }))
      .filter((p): p is { tile: Tile; n: number } => p.n !== null)
      .sort((p, q) => p.n - q.n)[0]?.tile;
  if (chosen && free(chosen)) return { kind: "ask", tile: chosen, any: refused !== undefined };
  const open = nearest(places.filter(free));
  if (open) return { kind: "ask", tile: open, any: refused !== undefined };
  const held = nearest(places);
  return held
    ? { kind: "ask", tile: held, any: true }
    : { kind: "unreachable", tile: chosen || places[0] };
}
