import { walkDir } from "./avatar";
import type { Motion, Rest } from "./move";
import { isFlyingPet, restTiles, sideTiles, type PetPose, type PetRest } from "./pet";
import { petBridge, petNode, seatRestTile, walkProgress, type ActiveWalk } from "./walk";
import type { Tile, WalkGrid } from "./walk-path";

/** A tile a pet stands on plus a pixel offset `dx` (the 8 px overlap beside its owner); absent `dx` is 0. */
export type PetTile = Tile & { dx?: number; front?: true };

/** The rest tile of every occupied seat that has a pet, by seat id (`DrawList.petRests`). */
export type PetRests = Readonly<Record<string, PetRest>>;

/** A pet's drawn state at one instant (GAME-041): tile units (fractional while walking), pixel offset, pose and opacity. */
export type PetFrame = {
  x: number;
  y: number;
  dx: number;
  pose: PetPose;
  alpha: number;
  front?: true;
};

/** The pet's offset from the middle of its owner's tile on a standing spot (PRE-17): half a step aside. */
export const STAND_PET_DX = 8;

/** What the allocator needs of an owner: who (seed, pet) and where the character ends up (a destination, never walk state). */
export type PetOwner = Pick<Motion, "who" | "rest"> & Partial<Pick<Motion, "seatId" | "spawn">>;

/** SIM-248: a lobby character at home stands on its spawn facing "s" (as `motionFrame` draws it); its pet rests as a standing owner's. */
export const petRestOf = (o: PetOwner): Rest =>
  o.rest.kind === "seat" && o.seatId === null && o.spawn
    ? { kind: "stand", tile: o.spawn, dir: "s" }
    : o.rest;

type FreeGrid = Pick<WalkGrid, "w" | "h" | "free">;

/**
 * OQ-253 phase 2 (GAME-041.1): the rest of every pet whose owner is off its seat (standing, or on a sofa or public chair
 * spot), by owner seed. The seat rests in `rests` are placed first and never shift: their tiles are reserved. Owners are
 * placed in member (seed) order, so every browser agrees. A standing owner's pet tries behind, then left, then right; a
 * sit spot uses the literal OQ-253 order (left, right, behind); with none free it overlaps the owner's tile (8 px).
 */
export function offSeatRests(
  owners: readonly PetOwner[],
  grid: FreeGrid,
  rests: PetRests | undefined,
): Record<string, PetRest> {
  const placed = owners.flatMap((o) => {
    const rest = petRestOf(o);
    return o.who.pet && rest.kind !== "seat" ? [{ who: o.who, pet: o.who.pet, rest }] : [];
  });
  if (placed.length === 0) return {};
  const reserved = new Set<string>();
  for (const r of Object.values(rests ?? {}))
    if (r.dx === 0 && !isFlyingPet(r.prefix)) reserved.add(`${r.tileX},${r.tileY}`);
  const out: Record<string, PetRest> = {};
  // PRE-17: on a standing spot the pet sits at its owner's feet and takes no tile.
  const atFeet = new Set(
    placed.filter((o) => o.rest.kind === "sit" && o.rest.pose === "stand").map((o) => o.who.seed),
  );
  const stood = new Set(placed.filter((o) => o.rest.kind === "stand").map((o) => o.who.seed));
  const all = placed.map((o) => ({
    seatId: o.who.seed,
    memberId: o.who.seed,
    prefix: o.pet,
    x: o.rest.tile.x,
    y: o.rest.tile.y,
    dir: o.rest.dir,
  }));
  const anchors = all.filter((a) => !atFeet.has(a.seatId));
  for (const a of all) {
    if (!atFeet.has(a.seatId)) continue;
    const at = { tileX: a.x, tileY: a.y, dx: STAND_PET_DX, front: true as const };
    out[a.seatId] = { ...a, seatId: `scene:${a.x},${a.y}`, ...at };
  }
  const tiles = restTiles(anchors, (x, y) => grid.free[y * grid.w + x] === 1, grid, {
    reserved,
    order: (a) => {
      const s = sideTiles(a.dir);
      return stood.has(a.seatId) ? [s[2], s[0], s[1]] : s;
    },
  });
  for (const a of anchors) {
    const t = tiles[a.seatId];
    const spot = `${stood.has(a.seatId) ? "stand" : "spot"}:${a.x},${a.y}`;
    out[a.seatId] = { ...a, seatId: spot, tileX: t.tile.x, tileY: t.tile.y, dx: t.dx };
  }
  return out;
}

/** The rests of pets whose owner sits still on a sofa or public chair spot: only these fall asleep (OQ-254). */
export function offSeatSleepers(
  motions: readonly Motion[],
  offSeat: Readonly<Record<string, PetRest>>,
): PetRest[] {
  return motions.flatMap((m) => {
    const r =
      m.rest.kind === "sit" && m.rest.pose !== "stand" && m.walk === null && !isFlyingPet(m.who.pet)
        ? offSeat[m.who.seed]
        : undefined;
    return r ? [r] : [];
  });
}

/** The shared empty list: idle off (reduced motion) and rooms without resting pets keep one stable `pets` input. */
export const NO_PET_RESTS: readonly PetRest[] = [];

/** Seat pets then sleepers; `NO_PET_RESTS` when idle is off (`seatPets` undefined, no sleepers) or both are empty. */
export function restingPets(
  seatPets: readonly PetRest[] | undefined,
  sleepers: readonly PetRest[],
): readonly PetRest[] {
  if (!seatPets || (seatPets.length === 0 && sleepers.length === 0)) return NO_PET_RESTS;
  return sleepers.length === 0 ? seatPets : [...seatPets, ...sleepers];
}

/**
 * Where a pet rests when its owner stands or sits still (VIS-08): at the seat its seat rest (null when unknown); off the
 * seat the `offSeatRests` tile, given the other `owners` (the motions placed before it and after it in member order).
 * Null without a pet.
 */
export function petRestTile(
  m: Motion,
  grid: FreeGrid,
  rests: PetRests | undefined,
  owners?: readonly PetOwner[],
): PetTile | null {
  if (!m.who.pet) return null;
  if (petRestOf(m).kind === "seat") return m.seatId === null ? null : seatRestTile(rests, m.seatId);
  const others = (owners ?? []).filter((o) => o.who.seed !== m.who.seed);
  const r = offSeatRests([...others, m], grid, rests)[m.who.seed];
  return r ? { x: r.tileX, y: r.tileY, dx: r.dx, ...(r.front ? { front: true } : {}) } : null;
}

/** The pet of a standing or sitting owner as a static `sit` frame facing the owner's way, on its allocated rest. */
export function petRestFrame(m: Motion, rest: PetRest | undefined): PetFrame | null {
  const own = petRestOf(m);
  if (own.kind === "seat" || !rest) return null;
  return {
    x: rest.tileX,
    y: rest.tileY,
    dx: rest.dx,
    pose: { anim: "sit", dir: own.dir, frame: 0 },
    alpha: 1,
    ...(rest.front ? { front: true } : {}),
  };
}

/**
 * The tile a re-route or a chained step starts the pet from: where it stands, or the tile it is leaving mid-walk (the
 * new walk then carries it on from there, so it never jumps). Null without a pet.
 */
export function petTileAt(
  m: Motion,
  now: number,
  grid: FreeGrid,
  rests: PetRests | undefined,
  owners?: readonly PetOwner[],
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
  return petRestTile(m, grid, rests, owners);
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
      ...(at.front ? { front: true } : {}),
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
    // The walk's last step onto a standing spot already sorts as the rest does.
    ...(to.front && a === last - 1 ? { front: true } : {}),
  };
}
