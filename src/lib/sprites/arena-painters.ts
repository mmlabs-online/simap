/**
 * The two fighters' pets on the pet arena and the code-drawn hands of their moves (GAM-11 *On the arena*, OQ-354), as painters
 * of the overlay canvas. Every pet uses its own frames, so none needs new art. Pure code.
 */
import { HAND_SHAPES, HAND_W, type HandBox } from "@/lib/pet-battle/hands";
import { roundDamage, type BySide, type PetMove, type Side } from "@/lib/pet-battle/rules";
import { ARENA_FIGHTERS } from "./arena";
import { fnv1a } from "./avatar";
import { masksFor, opsRect, type DepthPainter, type Occluder } from "./depth";
import { isFlyingPet, petOps, petPoseOps, type PixelOp } from "./pet";
import { FLY_STEP_MS } from "./pet-fly";
import type { DrawOp, Rect } from "./placement";
import type { SpriteManifest } from "./types";

type FrameOp = Extract<DrawOp, { type: "frame" }>;

export type ArenaStage = {
  /** The arena's footprint in room px. */
  rect: Rect;
  /** The pet's draw key and the owner's member id (a flier's wing phase). The challenger stands on the left. */
  pets: BySide<{ prefix: string; seed: string }>;
  /** Lies down; null until the result, and for a draw or a void match. */
  loser: Side | null;
  /** The moves of the round being revealed; `t0` is its instant on this browser's `performance.now()` scale. */
  reveal: { moves: BySide<PetMove | null>; t0: number } | null;
};

/** An effect travels in `EFFECT_STEPS` positions and then stays: nothing blinks (GAM-11 *Reduced motion*). */
export const EFFECT_STEP_MS = 125;
export const EFFECT_STEPS = 4;
/** The hit of a revealed round, after `resolvedAt`: hearts change and the loser recoils (D245, D248). */
export const HIT_MS = 1250;
/** From this step on both pets are at rest again. */
const REST_STEP = 13;
/** How far a winner lunges, a tied pet lunges and a hurt pet recoils, in room px. */
const LUNGE_PX = 16;
const TIE_PX = 8;
const RECOIL_PX = 8;
/** OQ-354: these bundled pets get a few extra sparks around the same shape. */
export const SPARK_PETS: ReadonlySet<string> = new Set([
  "pet.magician",
  "pet.butterfly",
  "pet.snowman",
]);
/** A flier hovers this far above the floor. */
const HOVER_PX = 6;
/** The arena footprint is 96 px wide: the right side mirrors the left around it. */
const ARENA_W = 96;

const SIDES = [
  ["challenger", "left"],
  ["opponent", "right"],
] as const;

/** The effect's position: from 0 at `resolvedAt` to the last one, where it stays. Reduced motion starts there. */
export const effectStep = (t0: number, now: number, still: boolean): number =>
  still
    ? EFFECT_STEPS - 1
    : Math.max(0, Math.min(EFFECT_STEPS - 1, Math.floor((now - t0) / EFFECT_STEP_MS)));

const flies = (stage: ArenaStage, side: Side) =>
  isFlyingPet(stage.pets[side].prefix) && stage.loser !== side;

/** Whether the stage changes by itself (an effect on its way, or wings). */
export const arenaMoves = (stage: ArenaStage): boolean =>
  stage.reveal !== null || flies(stage, "challenger") || flies(stage, "opponent");

/** A pet's place during a reveal: `dx` towards the middle of the arena, and its walk frame. */
export type RevealPose = { dx: number; frame: number };

const AT_REST: RevealPose = { dx: 0, frame: 0 };

/**
 * Both pets in step `step` (125 ms) after `resolvedAt`: the one that lost a heart recoils, one that chose a move and
 * lost none lunges (half way on the same move).
 */
export function revealPose(step: number, moves: BySide<PetMove | null>): BySide<RevealPose> {
  const lost = roundDamage(moves);
  const of = (side: Side, other: Side): RevealPose => {
    if (lost[side] > 0) {
      if (step < 10 || step > 12) return AT_REST;
      return { dx: step === 12 ? -RECOIL_PX / 2 : -RECOIL_PX, frame: 0 };
    }
    if (!moves[side]) return AT_REST;
    const full = lost[other] > 0 ? LUNGE_PX : TIE_PX;
    if (step >= 4 && step < 8) return { dx: -3, frame: 0 };
    if (step === 8) return { dx: full / 2, frame: 1 };
    if (step === 9 || step === 10) return { dx: full, frame: 2 };
    return step === 11 ? { dx: full / 2, frame: 3 } : AT_REST;
  };
  return { challenger: of("challenger", "opponent"), opponent: of("opponent", "challenger") };
}

/** The pose of the stage's reveal at `now`; reduced motion shows the end at once. */
function poseOf(stage: ArenaStage, now: number, still: boolean): BySide<RevealPose> {
  if (!stage.reveal) return { challenger: AT_REST, opponent: AT_REST };
  const { t0, moves } = stage.reveal;
  const step = still ? REST_STEP : Math.floor((now - t0) / EFFECT_STEP_MS);
  return revealPose(step, moves);
}

/** Changes only when a frame of the stage changes. */
export function arenaFrameKey(
  stage: ArenaStage | null,
  o: { now: number; clock: number; still: boolean },
): string {
  if (!stage || o.still) return "";
  let step = "";
  if (stage.reveal) {
    const { challenger: a, opponent: b } = poseOf(stage, o.now, false);
    step = `e${effectStep(stage.reveal.t0, o.now, false)}p${a.dx},${a.frame},${b.dx},${b.frame}`;
  }
  const wings = flies(stage, "challenger") || flies(stage, "opponent");
  return `${step}${wings ? `f${Math.floor(o.clock / FLY_STEP_MS)}` : ""}`;
}

/** Moves the ops so the body frame sits bottom-centre in `box`; the shadow keeps its place under the body. */
function inBox(ops: readonly FrameOp[], box: Rect, lift: number): FrameOp[] {
  const body = ops.find((op) => op.key !== "pet.shadow");
  if (!body) return [];
  const dx = box.x + (box.w - body.w) / 2 - body.x;
  const dy = box.y + box.h - body.h - body.y;
  return ops.map((op) => ({
    ...op,
    x: op.x + dx,
    y: op.y + dy - (op.key === "pet.shadow" ? 0 : lift),
  }));
}

/** A pet's ops on its side of the arena: facing the other, moved by `pose`, or lying down. */
function fighterOps(
  stage: ArenaStage,
  side: Side,
  manifest: SpriteManifest,
  o: { clock: number; still: boolean },
  pose: RevealPose,
): FrameOp[] {
  const { prefix, seed } = stage.pets[side];
  const at = ARENA_FIGHTERS[side === "challenger" ? "left" : "right"];
  const box = { x: stage.rect.x + at.x, y: stage.rect.y + at.y, w: at.w, h: at.h };
  const right = side === "opponent";
  if (stage.loser === side && manifest.frames[`${prefix}.sleep`]) {
    // `petOps` mirrors a sleeper to face its owner: the owner is put towards the middle of the arena.
    const rest = { seatId: "", memberId: seed, prefix, x: right ? -1 : 1, y: 0, dir: "s" } as const;
    return inBox(petOps(manifest, { ...rest, tileX: 0, tileY: 0, dx: 0 }, true), box, 0);
  }
  const flying = flies(stage, side);
  // A flier keeps its wing clock; a walker takes the frame of its lunge.
  let frame = pose.frame;
  if (flying) frame = o.still ? 0 : (Math.floor(o.clock / FLY_STEP_MS) + (fnv1a(seed) % 4)) % 4;
  const ops = petPoseOps(manifest, prefix, { anim: "walk", dir: "e", frame }, 0, 0, 0);
  const faced = right
    ? ops.map((op) => (op.key === "pet.shadow" ? op : { ...op, flip: true }))
    : ops;
  const moved = { ...box, x: box.x + (right ? -pose.dx : pose.dx) };
  return inBox(faced, moved, flying ? HOVER_PX : 0);
}

const SPARKS: readonly HandBox[] = [
  [-4, -2, 2, 2],
  [15, -1, 2, 2],
  [-3, 13, 2, 2],
  [16, 12, 2, 2],
];
/** Where an effect starts and how far it travels per step, per move, in footprint px. */
const EFFECT_PATH: Record<PetMove, { x: number; step: number }> = {
  attack: { x: 32, step: 4 },
  guard: { x: 36, step: 1 },
  special: { x: 32, step: 4 },
};
/** The left effect runs higher than the right one, so both can be read. */
const EFFECT_Y: Record<Side, number> = { challenger: -1, opponent: 14 };

/** Ink rects with a light outline, so they read on any arena floor. */
function effectOps(stage: ArenaStage, side: Side, move: PetMove, step: number): PixelOp[] {
  const left = EFFECT_PATH[move].x + EFFECT_PATH[move].step * step;
  const x = side === "challenger" ? left : ARENA_W - left - HAND_W;
  const shape = SPARK_PETS.has(stage.pets[side].prefix)
    ? [...HAND_SHAPES[move], ...SPARKS]
    : HAND_SHAPES[move];
  const boxes = shape.map(([bx, by, w, h]) => ({
    x: stage.rect.x + x + (side === "challenger" ? bx : HAND_W - bx - w),
    y: stage.rect.y + EFFECT_Y[side] + by,
    w,
    h,
  }));
  return [
    ...boxes.map((r): PixelOp => ({
      type: "pixel",
      tone: "paper",
      x: r.x - 1,
      y: r.y - 1,
      w: r.w + 2,
      h: r.h + 2,
    })),
    ...boxes.map((r): PixelOp => ({ type: "pixel", tone: "ink", ...r })),
  ];
}

/**
 * The stage's painters: `arena:left`, `arena:right` and `arena:fx:*`, on the arena's bottom line, so the arena does not
 * hide them, furniture in front does and a character standing in front sorts after them. The hands go behind both pets,
 * so a lunging pet passes in front of them and keeps its face: all are `pet` painters, which `sortPainters` orders by
 * id on one line, `arena:fx:*` first. A pet whose frames are not loaded draws nothing.
 */
export function arenaPainters(
  stage: ArenaStage,
  o: {
    manifest: SpriteManifest;
    occluders: readonly Occluder[];
    now: number;
    clock: number;
    still: boolean;
  },
): DepthPainter[] {
  const baseY = stage.rect.y + stage.rect.h;
  const out: DepthPainter[] = [];
  const pose = poseOf(stage, o.now, o.still);
  const add = (id: string, ops: DepthPainter["ops"]) => {
    const rect = opsRect(ops);
    if (rect) {
      const mask = masksFor(o.occluders, baseY, rect);
      out.push({ id, kind: "pet", baseY, ops, alpha: 1, mask });
    }
  };
  for (const [side, at] of SIDES) {
    add(`arena:${at}`, fighterOps(stage, side, o.manifest, o, pose[side]));
    const move = stage.reveal?.moves[side];
    if (move) {
      const step = effectStep(stage.reveal!.t0, o.now, o.still);
      add(`arena:fx:${at}`, effectOps(stage, side, move, step));
    }
  }
  return out;
}
