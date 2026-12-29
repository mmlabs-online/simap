import { TILE, type DrawOp } from "./placement";
import type { Direction, SpriteManifest } from "./types";

type FrameOp = Extract<DrawOp, { type: "frame" }>;

/** OQ-254: a pet falls asleep after its owner has been seated this long, timed in each browser (no server time). */
export const PET_SLEEP_MS = 60_000;
/** One frame of the "zzz" glyph; there are three (it rises and drifts). */
export const ZZZ_FRAME_MS = 500;
export const ZZZ_FRAMES = 3;

/** A code-drawn pixel rect (the "zzz" glyph): `ink` is the dark body, `paper` the light outline. */
export type PixelOp = {
  type: "pixel";
  tone: "ink" | "paper";
  x: number;
  y: number;
  w: number;
  h: number;
};

/** Where an owner rests: the spot tile (a chair, or a desk-only seat's standing tile) and the way it faces. */
export type RestAnchor = {
  seatId: string;
  /** The owner's member id; pets are placed in this order so every browser agrees (OQ-253). */
  memberId: string;
  /** The pet's draw key, `pet.<id>` (or `pet.u-<uuid>-<ver>`): frames are `<prefix>.sit.<d>` and `<prefix>.sleep`. */
  prefix: string;
  x: number;
  y: number;
  dir: Direction;
};

/** GAME-046 / D221: the pets that fly around their owner's head instead of resting on a tile. Data, not scattered checks. */
export const FLYING_PETS: ReadonlySet<string> = new Set(["pet.butterfly"]);

export const isFlyingPet = (prefix: string | undefined): boolean =>
  prefix !== undefined && FLYING_PETS.has(prefix);

export type RestTile = { tile: { x: number; y: number }; dx: number; overlap: boolean };

/** A pet at rest: its owner's anchor plus the tile (and pixel offset) it sits on. */
export type PetRest = RestAnchor & {
  tileX: number;
  tileY: number;
  dx: number;
  /** A pet at its standing owner's feet (PRE-17): a small one is drawn in front of the owner. */
  front?: true;
};

/** Candidate tiles as offsets from the chair, in order: left, right (as seen from the chair's facing), behind. */
export function sideTiles(dir: Direction): { dx: number; dy: number }[] {
  switch (dir) {
    case "s":
      return [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: -1 },
      ];
    case "n":
      return [
        { dx: -1, dy: 0 },
        { dx: 1, dy: 0 },
        { dx: 0, dy: 1 },
      ];
    case "e":
      return [
        { dx: 0, dy: -1 },
        { dx: 0, dy: 1 },
        { dx: -1, dy: 0 },
      ];
    case "w":
      return [
        { dx: 0, dy: 1 },
        { dx: 0, dy: -1 },
        { dx: 1, dy: 0 },
      ];
  }
}

/** The overlap offset (px) when no tile is free: away from the desk for e/w, toward the owner's left for s/n (Decision 2). */
export const OVERLAP_DX: Record<Direction, number> = { s: 8, n: -8, e: -8, w: 8 };

/**
 * OQ-253: the first free candidate tile not already taken by another pet wins; pets are placed in member id order.
 * When none is free the pet overlaps the chair's tile (an overlap does not take a tile). Keyed by seat id.
 */
export function restTiles(
  anchors: readonly RestAnchor[],
  isFree: (x: number, y: number) => boolean,
  size: { w: number; h: number },
  opts?: {
    /** Tiles (`"x,y"`) no pet may take, skipped like a taken one (GAME-041.1: seat pets' tiles). */
    reserved?: ReadonlySet<string>;
    /** Replaces `sideTiles(a.dir)` per anchor (GAME-041.1: a standing owner's pet tries behind first). */
    order?: (a: RestAnchor) => readonly { dx: number; dy: number }[];
  },
): Record<string, RestTile> {
  const taken = new Set(anchors.map((a) => `${a.x},${a.y}`));
  const out: Record<string, RestTile> = {};
  const ordered = [...anchors].sort(
    (a, b) =>
      (a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0) ||
      (a.seatId < b.seatId ? -1 : a.seatId > b.seatId ? 1 : 0),
  );
  for (const a of ordered) {
    if (isFlyingPet(a.prefix)) {
      out[a.seatId] = { tile: { x: a.x, y: a.y }, dx: 0, overlap: true };
      continue;
    }
    let found: { x: number; y: number } | null = null;
    for (const c of opts?.order ? opts.order(a) : sideTiles(a.dir)) {
      const x = a.x + c.dx;
      const y = a.y + c.dy;
      if (x < 0 || y < 0 || x >= size.w || y >= size.h) continue;
      if (!isFree(x, y) || taken.has(`${x},${y}`) || opts?.reserved?.has(`${x},${y}`)) continue;
      found = { x, y };
      break;
    }
    if (found) {
      taken.add(`${found.x},${found.y}`);
      out[a.seatId] = { tile: found, dx: 0, overlap: false };
    } else {
      out[a.seatId] = { tile: { x: a.x, y: a.y }, dx: OVERLAP_DX[a.dir], overlap: true };
    }
  }
  return out;
}

export const petKey = (seatId: string, memberId: string) => `${seatId}|${memberId}`;

/** OQ-254: asleep once the owner has been drawn seated for `PET_SLEEP_MS`. */
export const sleepDue = (since: number, now: number) => now - since >= PET_SLEEP_MS;

/** The seated-since map for the next set of pets: a kept key keeps its time, a new key starts at `now`, a gone key drops. */
export function nextSince(
  prev: ReadonlyMap<string, number>,
  keys: readonly string[],
  now: number,
): Map<string, number> {
  return new Map(keys.map((k) => [k, prev.get(k) ?? now]));
}

/** Whether a pet is asleep: it has a start time and the delay has passed. */
export const isAsleep = (
  since: ReadonlyMap<string, number> | undefined,
  p: Pick<PetRest, "seatId" | "memberId"> & { prefix?: string },
  now: number,
) => {
  if (isFlyingPet(p.prefix)) return false;
  const t = since?.get(petKey(p.seatId, p.memberId));
  return t !== undefined && sleepDue(t, now);
};

/**
 * The pet's ops: its shadow, then the `sit` frame (facing the owner's way; `w` is `e` mirrored) or the `sleep` frame
 * (side view, mirrored to face the owner). Feet at the bottom centre of the tile (OQ-251). A missing frame draws nothing.
 */
export function petOps(manifest: SpriteManifest, rest: PetRest, sleeping: boolean): FrameOp[] {
  const sitDir = rest.dir === "w" ? "e" : rest.dir;
  const key = sleeping ? `${rest.prefix}.sleep` : `${rest.prefix}.sit.${sitDir}`;
  const frame = manifest.frames[key];
  const shadow = manifest.frames["pet.shadow"];
  if (!frame) return [];
  const flip = sleeping ? (rest.x - rest.tileX) * TILE - rest.dx < 0 : rest.dir === "w";
  const at = (k: string, f: NonNullable<typeof frame>): FrameOp => ({
    type: "frame",
    layer: "avatar",
    key: k,
    tint: null,
    x: rest.tileX * TILE + f.anchor[0] + rest.dx,
    y: rest.tileY * TILE + f.anchor[1],
    w: f.w,
    h: f.h,
    ...(flip ? { flip: true } : {}),
  });
  return [...(shadow ? [at("pet.shadow", shadow)] : []), at(key, frame)];
}

/** How a following pet is drawn (GAME-041): a walk frame (0..3), or the static `sit` frame. */
export type PetPose = { anim: "walk" | "sit"; dir: Direction; frame: number };

/**
 * A pet at a tile position (`x`/`y` in tile units, fractional while walking) plus a pixel offset `dx`: its shadow and the
 * `walk.<d>.<n>` frame (`w` is `e` mirrored unless `walk.w.<n>` exists) or the `sit` frame. A missing walk frame falls
 * back to `sit.<d>` (an uploaded pet may have no walk frames); both missing draw nothing (OQ-252).
 */
export function petPoseOps(
  manifest: SpriteManifest,
  prefix: string,
  pose: PetPose,
  x: number,
  y: number,
  dx: number,
): FrameOp[] {
  const frames = manifest.frames;
  let key: string | null = null;
  let flip = false;
  if (pose.anim === "walk") {
    const own = `${prefix}.walk.${pose.dir}.${pose.frame}`;
    const east = `${prefix}.walk.e.${pose.frame}`;
    if (frames[own]) key = own;
    else if (pose.dir === "w" && frames[east]) [key, flip] = [east, true];
  }
  if (key === null) {
    const sit = `${prefix}.sit.${pose.dir === "w" ? "e" : pose.dir}`;
    if (!frames[sit]) return [];
    [key, flip] = [sit, pose.dir === "w"];
  }
  const px = Math.round(x * TILE) + dx;
  const py = Math.round(y * TILE);
  const at = (k: string, f: NonNullable<(typeof frames)[string]>, mirror: boolean): FrameOp => ({
    type: "frame",
    layer: "avatar",
    key: k,
    tint: null,
    x: px + f.anchor[0],
    y: py + f.anchor[1],
    w: f.w,
    h: f.h,
    ...(mirror ? { flip: true } : {}),
  });
  const shadow = frames["pet.shadow"];
  return [...(shadow ? [at("pet.shadow", shadow, false)] : []), at(key, frames[key], flip)];
}

/** Ink rects of a 4 x 4 "z" (top bar, two diagonal pixels, bottom bar). */
const Z_INK = [
  { x: 0, y: 0, w: 4, h: 1 },
  { x: 2, y: 1, w: 1, h: 1 },
  { x: 1, y: 2, w: 1, h: 1 },
  { x: 0, y: 3, w: 4, h: 1 },
];

/**
 * The "zzz" glyph above a pet whose frame box starts at (`left`, `top`): a light outline under dark ink, rising 2 px and
 * drifting 1 px per frame (`frame` 0..2). Every pixel lies above `top`.
 */
export function zzzOps(left: number, top: number, frame: number): PixelOp[] {
  const gx = left + 8 + frame;
  const gy = top - 5 - frame * 2;
  return [
    ...Z_INK.map((r): PixelOp => ({
      type: "pixel",
      tone: "paper",
      x: gx + r.x - 1,
      y: gy + r.y - 1,
      w: r.w + 2,
      h: r.h + 2,
    })),
    ...Z_INK.map((r): PixelOp => ({
      type: "pixel",
      tone: "ink",
      x: gx + r.x,
      y: gy + r.y,
      w: r.w,
      h: r.h,
    })),
  ];
}
