import { walkDir } from "./avatar";
import type { Motion } from "./move";
import { OVERLAP_DX, type PetPose, type PetRest } from "./pet";
import type { Direction } from "./types";
import { petBridge, petNode, seatRestTile, walkProgress, type ActiveWalk } from "./walk";
import type { Tile, WalkGrid } from "./walk-path";

/** A tile a pet stands on plus a pixel offset `dx` (the 8 px overlap beside its owner); absent `dx` is 0. */
export type PetTile = Tile & { dx?: number };

/** The rest tile of every occupied seat that has a pet, by seat id (`DrawList.petRests`). */
export type PetRests = Readonly<Record<string, PetRest>>;

/** A pet's drawn state at one instant (GAME-041): tile units (fractional while walking), pixel offset, pose and opacity. */
export type PetFrame = { x: number; y: number; dx: number; pose: PetPose; alpha: number };

const BEHIND: Record<Direction, Tile> = {
  s: { x: 0, y: -1 },
  n: { x: 0, y: 1 },
  e: { x: -1, y: 0 },
  w: { x: 1, y: 0 },
};

/**
 * Where a pet rests when its owner stands or sits still (VIS-08): at the seat its seat rest (null when unknown); standing
 * the tile behind the owner, or the owner's tile with the 8 px offset when that tile is blocked or outside the room; on a
 * sit spot the spot tile with the offset (GAME-041.1 replaces the last two with the OQ-253 order). Null without a pet.
 */
export function petRestTile(
  m: Motion,
  grid: Pick<WalkGrid, "w" | "h" | "free">,
  rests: PetRests | undefined,
): PetTile | null {
  if (!m.who.pet) return null;
  const r = m.rest;
  if (r.kind === "seat") return seatRestTile(rests, m.seatId);
  const overlap = { x: r.tile.x, y: r.tile.y, dx: OVERLAP_DX[r.dir] };
  if (r.kind === "sit") return overlap;
  const x = r.tile.x + BEHIND[r.dir].x;
  const y = r.tile.y + BEHIND[r.dir].y;
  const inRoom = x >= 0 && y >= 0 && x < grid.w && y < grid.h;
  return inRoom && grid.free[y * grid.w + x] === 1 ? { x, y, dx: 0 } : overlap;
}

/** The pet of a standing or sitting owner as a static `sit` frame facing the owner's way; null at the seat or without a pet. */
export function petRestFrame(m: Motion, grid: Pick<WalkGrid, "w" | "h" | "free">): PetFrame | null {
  if (m.rest.kind === "seat") return null;
  const t = petRestTile(m, grid, undefined);
  return t
    ? { x: t.x, y: t.y, dx: t.dx ?? 0, pose: { anim: "sit", dir: m.rest.dir, frame: 0 }, alpha: 1 }
    : null;
}

/**
 * The tile a re-route or a chained step starts the pet from: where it stands, or the tile it is leaving mid-walk (the
 * new walk then carries it on from there, so it never jumps). Null without a pet.
 */
export function petTileAt(
  m: Motion,
  now: number,
  grid: Pick<WalkGrid, "w" | "h" | "free">,
  rests: PetRests | undefined,
): PetTile | null {
  if (!m.who.pet) return null;
  const w = m.walk;
  if (w && w.kind === "walk" && w.path.length > 1) {
    const pr = walkProgress(w, now);
    const segs = w.path.length - 1;
    if (pr.phase === "lead") return petNode(w, 0);
    if (pr.phase === "walk") return petNode(w, pr.i);
    if (pr.phase === "tail") return petNode(w, segs);
    if (pr.phase === "petTail") return petNode(w, Math.round(pr.petPos));
  }
  return petRestTile(m, grid, rests);
}

/**
 * The pet of a walking owner at `now`: one tile behind on `[petFrom, ...path.slice(0, -1), ...bridge]` at the owner's
 * progress, at the owner's speed, then along the bridge to its rest tile while the owner holds the end pose. A walk-out
 * leaves with the owner; a fade shows the pet at `petFrom` with the owner's opacity. Null without a pet.
 */
export function petFrame(w: ActiveWalk, now: number): PetFrame | null {
  if (!w.who.pet) return null;
  if (w.kind === "fade") {
    const at = w.petFrom;
    if (!at) return null;
    const t = now - w.t0;
    const p = w.duration <= 0 ? 1 : Math.min(1, Math.max(0, t / w.duration));
    return {
      x: at.x,
      y: at.y,
      dx: at.dx ?? 0,
      pose: { anim: "sit", dir: w.endPose?.dir ?? "s", frame: 0 },
      alpha: w.mode === "in" ? p : 1 - p,
    };
  }
  const segs = w.path.length - 1;
  if (segs < 1) return null;
  const pr = walkProgress(w, now);
  const last = segs + petBridge(w).length;
  const k = Math.min(pr.petPos, last);
  const a = Math.min(Math.floor(k), last - 1);
  const from = petNode(w, a);
  const to = petNode(w, a + 1);
  const f = k - a;
  const fdx = from.dx ?? 0;
  const moved = from.x !== to.x || from.y !== to.y;
  const ownerDir = walkDir(w.path[pr.i], w.path[pr.i + 1]);
  const dir = moved ? walkDir(from, to) : ownerDir;
  const moving = moved && (pr.phase === "walk" || pr.phase === "petTail");
  const done = pr.phase === "done";
  return {
    x: from.x + (to.x - from.x) * f,
    y: from.y + (to.y - from.y) * f,
    dx: fdx + ((to.dx ?? 0) - fdx) * f,
    pose: done
      ? { anim: "sit", dir: w.endPose?.dir ?? ownerDir, frame: 0 }
      : { anim: "walk", dir, frame: moving ? Math.floor(k * 4 + 0.5) % 4 : 0 },
    alpha: w.mode === "out" && done ? 0 : 1,
  };
}
