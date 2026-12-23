/**
 * The two fighters' pets on the pet arena and the code-drawn move effects (GAM-11 *On the arena*, OQ-354), as painters
 * of the overlay canvas. Every pet uses its own frames, so none needs new art. Pure code.
 */
import type { BySide, PetMove, Side } from "@/lib/pet-battle/rules";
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

/** Changes only when a frame of the stage changes. */
export function arenaFrameKey(
  stage: ArenaStage | null,
  o: { now: number; clock: number; still: boolean },
): string {
  if (!stage || o.still) return "";
  const step = stage.reveal ? `e${effectStep(stage.reveal.t0, o.now, false)}` : "";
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

/** A pet's ops on its side of the arena: standing and facing the other, or lying down. */
function fighterOps(
  stage: ArenaStage,
  side: Side,
  manifest: SpriteManifest,
  o: { clock: number; still: boolean },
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
  const frame =
    flying && !o.still ? (Math.floor(o.clock / FLY_STEP_MS) + (fnv1a(seed) % 4)) % 4 : 0;
  const ops = petPoseOps(manifest, prefix, { anim: "walk", dir: "e", frame }, 0, 0, 0);
  const faced = right
    ? ops.map((op) => (op.key === "pet.shadow" ? op : { ...op, flip: true }))
    : ops;
  return inBox(faced, box, flying ? HOVER_PX : 0);
}

type Box = readonly [x: number, y: number, w: number, h: number];

/** The three shapes, 14 x 13 px, drawn for the left side (facing right). */
const SHAPE_W = 14;
export const EFFECT_SHAPES: Record<PetMove, readonly Box[]> = {
  // Three slashes.
  attack: [0, 4, 8].flatMap((x): Box[] => [
    [x + 4, 0, 2, 3],
    [x + 3, 3, 2, 3],
    [x + 2, 6, 2, 3],
    [x + 1, 9, 2, 2],
    [x, 11, 2, 2],
  ]),
  // A thick arc in front of the guarding pet.
  guard: [
    [2, 0, 5, 2],
    [6, 2, 4, 2],
    [8, 4, 4, 5],
    [6, 9, 4, 2],
    [2, 11, 5, 2],
  ],
  // An eight-point star.
  special: [
    [4, 4, 6, 5],
    [6, 0, 2, 4],
    [6, 9, 2, 4],
    [0, 6, 4, 2],
    [10, 6, 4, 2],
    [2, 2, 2, 2],
    [10, 2, 2, 2],
    [2, 9, 2, 2],
    [10, 9, 2, 2],
  ],
};
const SPARKS: readonly Box[] = [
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
const EFFECT_Y: Record<Side, number> = { challenger: 8, opponent: 28 };

/** Ink rects with a light outline, so they read on any arena floor. */
function effectOps(stage: ArenaStage, side: Side, move: PetMove, step: number): PixelOp[] {
  const left = EFFECT_PATH[move].x + EFFECT_PATH[move].step * step;
  const x = side === "challenger" ? left : ARENA_W - left - SHAPE_W;
  const shape = SPARK_PETS.has(stage.pets[side].prefix)
    ? [...EFFECT_SHAPES[move], ...SPARKS]
    : EFFECT_SHAPES[move];
  const boxes = shape.map(([bx, by, w, h]) => ({
    x: stage.rect.x + x + (side === "challenger" ? bx : SHAPE_W - bx - w),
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
 * hide them, furniture in front does and a character standing in front sorts after them. A pet whose frames are not
 * loaded draws nothing.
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
  const add = (id: string, kind: "pet" | "ambient", ops: DepthPainter["ops"]) => {
    const rect = opsRect(ops);
    if (rect) {
      out.push({ id, kind, baseY, ops, alpha: 1, mask: masksFor(o.occluders, baseY, rect) });
    }
  };
  for (const [side, at] of SIDES) {
    add(`arena:${at}`, "pet", fighterOps(stage, side, o.manifest, o));
    const move = stage.reveal?.moves[side];
    if (move) {
      const step = effectStep(stage.reveal!.t0, o.now, o.still);
      add(`arena:fx:${at}`, "ambient", effectOps(stage, side, move, step));
    }
  }
  return out;
}
