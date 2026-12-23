/**
 * The two fighters' pets on the pet arena and the code-drawn hands of their moves (GAM-11 *On the arena*, OQ-354), as painters
 * of the overlay canvas. Every pet uses its own frames, so none needs new art. Pure code.
 */
import { HAND_SHAPES, HAND_W, type HandBox } from "@/lib/pet-battle/hands";
import type { AttackStyle } from "@/lib/pet-battle/attack-style";
import { roundDamage, type BySide, type PetMove, type Side } from "@/lib/pet-battle/rules";
import { ARENA_FIGHTERS } from "./arena";
import { fnv1a } from "./avatar";
import { masksFor, opsRect, type DepthPainter, type Occluder } from "./depth";
import { isFlyingPet, petOps, petPoseOps, type PixelOp } from "./pet";
import { FLY_STEP_MS } from "./pet-fly";
import type { DrawOp, Rect } from "./placement";
import { reachOf, type Front } from "./silhouette";
import type { SpriteManifest } from "./types";

type FrameOp = Extract<DrawOp, { type: "frame" }>;

export type ArenaStage = {
  /** The arena's footprint in room px. */
  rect: Rect;
  /** The pet's draw key and the owner's member id (a flier's wing phase). The challenger stands on the left. */
  pets: BySide<{ prefix: string; seed: string }>;
  /** Lies down; null until the result, and for a draw or a void match. */
  loser: Side | null;
  /**
   * The moves of the round being revealed and how its winner attacks; `t0` is its instant on this browser's
   * `performance.now()` scale.
   */
  reveal: { moves: BySide<PetMove | null>; t0: number; style: AttackStyle } | null;
};

/** An effect travels in `EFFECT_STEPS` positions and then stays: nothing blinks (GAM-11 *Reduced motion*). */
export const EFFECT_STEP_MS = 125;
export const EFFECT_STEPS = 4;
/** The hit of a revealed round, after `resolvedAt`: the pets touch and the hearts change (D245, D248, D249). */
export const HIT_MS = 1250;
/** The pets move from this step, after the hands have travelled. */
const MOVE_STEP = EFFECT_STEPS;
/** The step of the hit, and the first one in which both pets are at rest again. */
const HIT_STEP = HIT_MS / EFFECT_STEP_MS;
const REST_STEP = 14;
/** OQ-354: these bundled pets get a few extra sparks around the same shape. */
export const SPARK_PETS: ReadonlySet<string> = new Set([
  "pet.magician",
  "pet.butterfly",
  "pet.snowman",
]);
/** A flier hovers this far above the floor. */
const HOVER_PX = 6;
/** The floor line of both fighters' boxes, in footprint px. */
const FLOOR_Y = ARENA_FIGHTERS.left.y + ARENA_FIGHTERS.left.h;
/** A jumping pet's top stays at this footprint row or below: the heart pills end above it. */
const TOP_Y = -3;
/** At the hit the pets share at least this many rows where their heights allow it. */
const HIT_ROWS = 4;
/** The impact spark's centre is this far above the lower pet's top, and never above this footprint row. */
const SPARK_ABOVE = 6;
const SPARK_MIN_Y = 5;
/** A pet whose visible height is above this is large; thrown, it is lifted no higher than `THROWN_LARGE_LIFT`. */
const LARGE_PX = 32;
const THROWN_LARGE_LIFT = 4;
/** Half the burst: how far it steps aside from a taller pet, which would else hide it. */
const SPARK_ASIDE = 5;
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

/**
 * A pet's place during a reveal, towards the other pet: `px` plus `part` of the reach (how far the pets must close in to
 * touch), `lift` px above the floor, its walk frame, and whether it looks away.
 */
export type RevealPose = { px: number; part: number; lift: number; frame: number; turn?: boolean };

const at = (px: number, frame: number, lift = 0): RevealPose => ({ px, part: 0, lift, frame });
const to = (part: number, frame: number, lift = 0): RevealPose => ({ px: 0, part, lift, frame });
const away = (p: RevealPose): RevealPose => ({ ...p, turn: true });
const AT_REST = at(0, 0);

/** The winner's steps 4 to 13 per style; step 10 is the hit, where its part is 1. */
const ATTACKS: Record<AttackStyle, readonly RevealPose[]> = {
  // Winds up, one flat rush, pushes on.
  headbutt: [
    at(-4, 1),
    at(-8, 0),
    at(-8, 0),
    at(-8, 0),
    to(1 / 3, 1),
    to(2 / 3, 3),
    to(1, 2),
    to(1, 2),
    to(1 / 2, 3),
    to(1 / 4, 1),
  ],
  // Waits, one high arc, bounces off.
  pounce: [
    at(-4, 0),
    at(-4, 0),
    at(-4, 0),
    to(1 / 4, 1, 12),
    to(1 / 2, 1, 18),
    to(3 / 4, 1, 16),
    to(1, 2, 8),
    to(2 / 3, 1, 8),
    to(1 / 3, 3),
    to(1 / 6, 1),
  ],
  // A feint, runs back, returns and hits.
  dash: [
    to(1 / 3, 1),
    to(2 / 3, 2),
    to(2 / 3, 2),
    away(to(1 / 4, 1)),
    at(-6, 0),
    to(1 / 2, 1),
    to(1, 2),
    to(2 / 3, 0),
    away(to(1 / 3, 1)),
    away(to(1 / 8, 3)),
  ],
};
/** The loser: hit in its place, then thrown up and back. */
const THROWN: readonly RevealPose[] = [
  ...Array<RevealPose>(7).fill(AT_REST),
  at(-6, 0, 10),
  at(-12, 0),
  at(-6, 1, 2),
];
/** Each pet on the same move: both bump in the middle and bounce back. */
const TIE: readonly RevealPose[] = [
  at(-4, 0),
  at(-4, 0),
  at(-4, 0),
  at(-4, 0),
  to(1 / 6, 1),
  to(1 / 3, 3),
  to(1 / 2, 2),
  to(1 / 6, 2, 6),
  at(-4, 0),
  at(-2, 0),
];

/**
 * Both pets in step `step` (125 ms) after `resolvedAt`: the one that lost a heart is hit and thrown, one that chose a
 * move and lost none attacks in `style`, or bumps into the other on the same move.
 */
export function revealPose(
  step: number,
  moves: BySide<PetMove | null>,
  style: AttackStyle,
): BySide<RevealPose> {
  const lost = roundDamage(moves);
  const of = (side: Side, other: Side): RevealPose => {
    let track: readonly RevealPose[] | null = null;
    if (lost[side] > 0) track = THROWN;
    else if (moves[side]) track = lost[other] > 0 ? ATTACKS[style] : TIE;
    return track?.[step - MOVE_STEP] ?? AT_REST;
  };
  return { challenger: of("challenger", "opponent"), opponent: of("opponent", "challenger") };
}

const revealStep = (t0: number, now: number) => Math.floor((now - t0) / EFFECT_STEP_MS);

/** The pose of the stage's reveal in `step`. */
function poseOf(stage: ArenaStage, step: number): BySide<RevealPose> {
  if (!stage.reveal) return { challenger: AT_REST, opponent: AT_REST };
  return revealPose(step, stage.reveal.moves, stage.reveal.style);
}

/** Changes only when a frame of the stage changes. */
export function arenaFrameKey(
  stage: ArenaStage | null,
  o: { now: number; clock: number; still: boolean },
): string {
  if (!stage || o.still) return "";
  let step = "";
  if (stage.reveal) {
    const { challenger, opponent } = poseOf(stage, revealStep(stage.reveal.t0, o.now));
    const key = (p: RevealPose) => `${p.px},${p.part},${p.lift},${p.frame},${p.turn ? 1 : 0}`;
    step = `e${effectStep(stage.reveal.t0, o.now, false)}p${key(challenger)};${key(opponent)}`;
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

type FrontOf = (key: string) => Front | null;
type PlaceOptions = {
  manifest: SpriteManifest;
  clock: number;
  still: boolean;
  front?: FrontOf;
};

const bodyOf = (ops: readonly FrameOp[]) => ops.find((op) => op.key !== "pet.shadow");

/**
 * A pet's ops at rest on its side of the arena, facing the other (or away, `turn`) on the floor, or lying down, and how
 * high it hovers.
 */
function fighterOps(
  stage: ArenaStage,
  side: Side,
  o: PlaceOptions,
  pose: RevealPose,
): { ops: FrameOp[]; hover: number; lies: boolean } {
  const { prefix, seed } = stage.pets[side];
  const spot = ARENA_FIGHTERS[side === "challenger" ? "left" : "right"];
  const box = { x: stage.rect.x + spot.x, y: stage.rect.y + spot.y, w: spot.w, h: spot.h };
  const right = side === "opponent";
  if (stage.loser === side && o.manifest.frames[`${prefix}.sleep`]) {
    // `petOps` mirrors a sleeper to face its owner: the owner is put towards the middle of the arena.
    const rest = { seatId: "", memberId: seed, prefix, x: right ? -1 : 1, y: 0, dir: "s" } as const;
    const ops = petOps(o.manifest, { ...rest, tileX: 0, tileY: 0, dx: 0 }, true);
    return { ops: inBox(ops, box, 0), hover: 0, lies: true };
  }
  const flying = flies(stage, side);
  // A flier keeps its wing clock; a walker takes the frame of its pose.
  let frame = pose.frame;
  if (flying) frame = o.still ? 0 : (Math.floor(o.clock / FLY_STEP_MS) + (fnv1a(seed) % 4)) % 4;
  const ops = petPoseOps(o.manifest, prefix, { anim: "walk", dir: "e", frame }, 0, 0, 0);
  const faced =
    right !== (pose.turn === true)
      ? ops.map((op) => (op.key === "pet.shadow" ? op : { ...op, flip: true }))
      : ops;
  return { ops: inBox(faced, box, 0), hover: flying ? HOVER_PX : 0, lies: false };
}

/** A pet on the arena: its ops, moved `x` px towards the other one and lifted `lift` px. */
type Placed = { ops: FrameOp[]; x: number; lift: number };

const shifted = (ops: readonly FrameOp[], side: Side, x: number, lift: number): FrameOp[] =>
  ops.map((op) => ({
    ...op,
    x: op.x + (side === "challenger" ? x : -x),
    y: op.y - (op.key === "pet.shadow" ? 0 : lift),
  }));

/** Both pets where their poses of `step` put them, measured by the visible pixels of the frames they are drawn with. */
function placePets(stage: ArenaStage, o: PlaceOptions, step: number) {
  const pose = poseOf(stage, step);
  const lost = stage.reveal ? roundDamage(stage.reveal.moves) : { challenger: 0, opponent: 0 };
  const measure = (side: Side) => {
    const drawn = fighterOps(stage, side, o, pose[side]);
    const body = bodyOf(drawn.ops);
    const w = body?.w ?? 0;
    // Pixels that cannot be read: 3/4 of the frame counts as visible.
    const front: Front = body
      ? (o.front?.(body.key) ?? Array<number>(body.h).fill((3 * w) / 8))
      : [];
    const top = front.findIndex((v) => v !== null);
    const height = top < 0 ? 0 : front.length - top;
    let cap = Math.max(0, FLOOR_Y - TOP_Y - height);
    // A large pet thrown higher would put its face behind the "-1".
    if (lost[side] > 0 && height > LARGE_PX) cap = Math.min(cap, THROWN_LARGE_LIFT);
    const lift = drawn.lies ? 0 : Math.min(cap, pose[side].lift + drawn.hover);
    return { ...drawn, pose: pose[side], w, front, height, lift };
  };
  const a = measure("challenger");
  const b = measure("opponent");
  const meet = () => reachOf(a.front, a.lift, b.front, b.lift);
  let contact = meet();
  if (step === HIT_STEP) {
    // A hit needs shared rows: the higher pet comes down to the lower one.
    while (contact.rows < HIT_ROWS && (a.lift > 0 || b.lift > 0)) {
      if (a.lift >= b.lift) a.lift--;
      else b.lift--;
      contact = meet();
    }
  }
  const { reach } = contact;
  // A lying pet stays put; a pet thrown back stays inside the arena.
  const along = (p: typeof a) =>
    p.lies
      ? 0
      : Math.max(
          p.w / 2 - (ARENA_FIGHTERS.left.x + 16),
          Math.round(p.pose.px + p.pose.part * reach),
        );
  const left = along(a);
  // Two halves of an odd reach both round up: the right pet takes the rest.
  const both = a.pose.part === 0.5 && b.pose.part === 0.5;
  const right = both ? reach - left : along(b);
  const placed = (p: typeof a, side: Side, x: number): Placed => ({
    ops: shifted(p.ops, side, x, p.lift),
    x,
    lift: p.lift,
  });
  return {
    challenger: placed(a, "challenger", left),
    opponent: placed(b, "opponent", right),
    /** Where the pets meet, for the spark, in footprint px. */
    contact: {
      x: ARENA_FIGHTERS.left.x + 16 + left + contact.frontA,
      tops: [FLOOR_Y - a.height - a.lift, FLOOR_Y - b.height - b.lift] as const,
    },
  };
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
const inked = (boxes: readonly Rect[]): PixelOp[] => [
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

/** A move's hand on its way to the middle. */
function effectOps(stage: ArenaStage, side: Side, move: PetMove, step: number): PixelOp[] {
  const left = EFFECT_PATH[move].x + EFFECT_PATH[move].step * step;
  const x = side === "challenger" ? left : ARENA_W - left - HAND_W;
  const shape = SPARK_PETS.has(stage.pets[side].prefix)
    ? [...HAND_SHAPES[move], ...SPARKS]
    : HAND_SHAPES[move];
  return inked(
    shape.map(([bx, by, w, h]) => ({
      x: stage.rect.x + x + (side === "challenger" ? bx : HAND_W - bx - w),
      y: stage.rect.y + EFFECT_Y[side] + by,
      w,
      h,
    })),
  );
}

/** The impact spark around its centre: a burst in the step of the hit, then only its corners, further out. */
const IMPACT: readonly (readonly HandBox[])[] = [
  [
    [-2, -2, 4, 4],
    [-5, -5, 2, 2],
    [3, -5, 2, 2],
    [-5, 3, 2, 2],
    [3, 3, 2, 2],
  ],
  [
    [-7, -7, 2, 2],
    [5, -7, 2, 2],
    [-7, 5, 2, 2],
    [5, 5, 2, 2],
  ],
];

function impactOps(
  stage: ArenaStage,
  contact: { x: number; tops: readonly [number, number] },
  boxes: readonly HandBox[],
) {
  const [left, right] = contact.tops;
  // Above the lower pet; where the other one is tall enough to reach it, on the lower pet's side of the contact.
  const y = Math.max(SPARK_MIN_Y, Math.max(left, right) - SPARK_ABOVE);
  const tall = Math.abs(left - right) >= SPARK_ABOVE;
  const x = contact.x + (tall ? (left > right ? -SPARK_ASIDE : SPARK_ASIDE) : 0);
  // The hands' tones the other way round, so it reads as a flash on top of a hand too.
  return inked(
    boxes.map(([bx, by, w, h]) => ({ x: stage.rect.x + x + bx, y: stage.rect.y + y + by, w, h })),
  ).map((op): PixelOp => ({ ...op, tone: op.tone === "ink" ? "paper" : "ink" }));
}

/**
 * The stage's painters, on the arena's bottom line, so the arena does not hide them, furniture in front does and a
 * character standing in front sorts after them. All are `pet` painters, which `sortPainters` orders by id on one line:
 * `arena:left` and `arena:right` at rest, after the hands (`arena:fx:*`). While they move, the attacker (the right pet
 * on a tie) is drawn last, as `arena:up:<side>` with its shadow first of all (`arena:down:<side>`), and the impact spark
 * (`arena:hit`) goes behind both pets, so nothing covers a face. A pet whose frames are not loaded draws nothing.
 */
export function arenaPainters(
  stage: ArenaStage,
  o: PlaceOptions & { occluders: readonly Occluder[]; now: number },
): DepthPainter[] {
  const baseY = stage.rect.y + stage.rect.h;
  const out: DepthPainter[] = [];
  const add = (id: string, ops: DepthPainter["ops"]) => {
    const rect = opsRect(ops);
    if (rect) {
      const mask = masksFor(o.occluders, baseY, rect);
      out.push({ id, kind: "pet", baseY, ops, alpha: 1, mask });
    }
  };
  const { reveal } = stage;
  const step = reveal && !o.still ? revealStep(reveal.t0, o.now) : REST_STEP;
  // Who attacks: the pet that lost nothing against a loser, the right one on a tie, none when both missed.
  let attacker: Side | null = null;
  if (reveal && step >= MOVE_STEP && step < REST_STEP) {
    const lost = roundDamage(reveal.moves);
    if (reveal.moves.opponent && lost.opponent === 0) attacker = "opponent";
    else if (reveal.moves.challenger && lost.challenger === 0) attacker = "challenger";
  }
  // At rest nothing is measured: no pixels are read.
  const pets = attacker ? placePets(stage, o, step) : null;
  for (const [side, spot] of SIDES) {
    let ops: FrameOp[];
    if (pets) ops = pets[side].ops;
    else {
      const rest = fighterOps(stage, side, o, AT_REST);
      ops = shifted(rest.ops, side, 0, rest.hover);
    }
    if (side === attacker) {
      add(
        `arena:down:${spot}`,
        ops.filter((op) => op.key === "pet.shadow"),
      );
      add(
        `arena:up:${spot}`,
        ops.filter((op) => op.key !== "pet.shadow"),
      );
    } else add(`arena:${spot}`, ops);
    if (reveal?.moves[side]) {
      add(
        `arena:fx:${spot}`,
        effectOps(stage, side, reveal.moves[side], effectStep(reveal.t0, o.now, o.still)),
      );
    }
  }
  const spark = IMPACT[step - HIT_STEP];
  if (attacker && spark) {
    // Both steps sit where the pets met.
    const hit = step === HIT_STEP ? pets! : placePets(stage, o, HIT_STEP);
    if (bodyOf(hit.challenger.ops) && bodyOf(hit.opponent.ops)) {
      add("arena:hit", impactOps(stage, hit.contact, spark));
    }
  }
  return out;
}
