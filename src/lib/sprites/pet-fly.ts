import { fnv1a } from "./avatar";
import { isFlyingPet, petOps, petPoseOps, type PetPose, type PetRest } from "./pet";
import { TILE, type DrawOp } from "./placement";
import type { SpriteManifest } from "./types";

type FrameOp = Extract<DrawOp, { type: "frame" }>;

/** GAME-046 / D221: a flat ellipse around the top of the owner's head; one lap, one position per ambient step. */
export const FLY_RX_PX = 12;
export const FLY_RY_PX = 3;
export const FLY_PERIOD_MS = 4000;
export const FLY_STEP_MS = 125;
/** The body frame's cell top relative to the owner's `headY` (the D80 name-tag line), before the vertical offset. */
export const FLY_TOP_PX = -2;

export type FlyOffset = { dx: number; dy: number; frame: number; flip: boolean };

/** Where the owner is: tile units (may be fractional while walking) and the top of the owner's drawn art, in room px. */
export type FlyAnchor = { x: number; y: number; headY: number };

const norm = (n: number) => Math.round(n) + 0;

/**
 * The butterfly's offset from the top of its owner's head at wall-clock `clock` (ms), stepped every `FLY_STEP_MS`.
 * Phase, direction and wing phase come from `seed`, so every viewer sees the same circle. `null` is the still pose
 * (reduced motion, idle off): top centre of the ellipse, wings open.
 */
export function flyOffset(clock: number | null, seed: string): FlyOffset {
  if (clock === null) return { dx: 0, dy: -FLY_RY_PX, frame: 0, flip: false };
  const step = Math.floor(clock / FLY_STEP_MS);
  const h = fnv1a(seed);
  const sign = (h >>> 16) & 1 ? 1 : -1;
  const t = (step * FLY_STEP_MS + (h % FLY_PERIOD_MS)) % FLY_PERIOD_MS;
  const a = (sign * 2 * Math.PI * t) / FLY_PERIOD_MS;
  return {
    dx: norm(FLY_RX_PX * Math.cos(a)),
    dy: norm(FLY_RY_PX * Math.sin(a)),
    frame: (step + (h % 4)) % 4,
    flip: -Math.sin(a) * sign < 0,
  };
}

/**
 * The butterfly's ops: its shadow on the floor under it (the owner's ground point, x following `dx`) and its body frame
 * above the owner's head. `front` is true on the near half of the ellipse (drawn over the owner). A missing frame
 * draws nothing.
 */
export function flyOps(
  manifest: SpriteManifest,
  prefix: string,
  at: FlyAnchor,
  seed: string,
  clock: number | null,
): { shadow: FrameOp | null; body: FrameOp | null; front: boolean } {
  const o = flyOffset(clock, seed);
  const pose: PetPose =
    clock === null
      ? { anim: "walk", dir: "s", frame: 0 }
      : { anim: "walk", dir: o.flip ? "w" : "e", frame: o.frame };
  const ops = petPoseOps(manifest, prefix, pose, at.x, at.y, o.dx);
  const body = ops.find((op) => op.key !== "pet.shadow");
  if (!body) return { shadow: null, body: null, front: false };
  const shadow = ops.find((op) => op.key === "pet.shadow") ?? null;
  return {
    shadow,
    body: { ...body, y: Math.round(at.headY) + FLY_TOP_PX + o.dy },
    front: clock !== null && o.dy >= 0,
  };
}

/** The static layer's ops of a resting pet: `petOps` for every pet but a flier, which is its still frame above `headY`. */
export function staticPetOps(manifest: SpriteManifest, rest: PetRest, headY?: number): FrameOp[] {
  if (!isFlyingPet(rest.prefix)) return petOps(manifest, rest, false);
  const f = flyOps(
    manifest,
    rest.prefix,
    { x: rest.x, y: rest.y, headY: headY ?? rest.y * TILE },
    rest.memberId,
    null,
  );
  return [...(f.shadow ? [f.shadow] : []), ...(f.body ? [f.body] : [])];
}

export const hasFlier = (prefixes: readonly (string | undefined)[]): boolean =>
  prefixes.some(isFlyingPet);

/** Changes only on `FLY_STEP_MS` steps; empty when nothing flies or the flier is still. */
export const flyFrameKey = (on: boolean, clock: number): string =>
  on ? `f${Math.floor(clock / FLY_STEP_MS)}` : "";
