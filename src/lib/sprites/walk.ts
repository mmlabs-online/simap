import { isTypingTarget } from "./move-input";
import { characterOfView } from "@/lib/character-look/resolve";
import type { SeatPresence } from "@/lib/presence/seat-presence";
import { walkDir } from "./avatar";
import {
  characterOps,
  restPose,
  toFrameOps,
  walkKeyFrame,
  type CharacterLook,
  type Pose,
} from "./character";
import type { SeatView } from "./layout";
import { TILE, type DrawnPresence, type DrawOp } from "./placement";
import type { PixelLook } from "./pixel-look";
import type { SpriteManifest } from "./types";
import { findPath, pathFromDoor, type Tile, type WalkGrid } from "./walk-path";

/** Walk and fade timing (PRE-07): 357 ms per tile (0.7x speed, Ming 2026-11-30), a whole walk capped at 4.3 s, at most 8 walkers at once. */
export const STEP_MS = 357;
export const MAX_WALK_MS = 4300;
export const FADE_MS = 250;
/** Frames of one walk cycle (VIS-02: stand, left step, stand, right step), one cycle per tile: about 89 ms a frame. */
export const WALK_FRAMES = 4;
export const MAX_WALKERS = 8;
/** One sit<->stand transition frame (VIS-02, GAME-011), played at the chair before a walk out and after a walk in. */
export const TRANSITION_MS = 150;

export type Who = { seed: string; look: PixelLook | null; character?: CharacterLook };

/** What changed in a room's presence between two answers. */
export type Intent =
  | { kind: "in"; seat: string; who: Who }
  | { kind: "out"; seat: string; who: Who }
  | { kind: "move"; from: string; to: string; who: Who };

type Views = Readonly<Record<string, SeatView>>;
type Presence = Readonly<Record<string, SeatPresence>>;

/** The last known presence of one room. */
export type Baseline = { roomId: string; layout?: object; presence: Presence; views: Views };

/** One character on the walker layer: a walk along `path`, or a fade at `path[0]`. Times in ms. */
export type ActiveWalk = {
  id: string;
  seed: string;
  kind: "walk" | "fade";
  mode: "in" | "out" | "move";
  who: Who;
  path: Tile[];
  t0: number;
  /** Total ms: `leadMs` + the walk + `tailMs` (a fade: its own length). */
  duration: number;
  /** Transition ms before the first step (walk out of a seat) and after the last (walk into a seat); 0 without a transition. */
  leadMs: number;
  tailMs: number;
  /** The pose before the first step and after the last (null: stand facing the walking direction). */
  startPose: Pose | null;
  endPose: Pose | null;
  /** The seat drawn as away on the static layer until this walk ends. */
  hideSeat: string | null;
};

export type WalkState = { walks: ActiveWalk[] };

export const NO_WALKS: WalkState = { walks: [] };

const isHere = (presence: Presence, views: Views, seat: string): string | null => {
  const seed = views[seat]?.avatarSeed ?? null;
  return presence[seat] === "present" ? seed : null;
};

function present(presence: Presence, views: Views): Map<string, { seat: string; who: Who }> {
  const out = new Map<string, { seat: string; who: Who }>();
  for (const seat of Object.keys(presence).sort()) {
    const seed = isHere(presence, views, seat);
    if (seed !== null) {
      const { look, character } = views[seat];
      out.set(`${seat}|${seed}`, {
        seat,
        who: { seed, look, ...(character ? { character } : {}) },
      });
    }
  }
  return out;
}

/** Check-ins, check-outs and moves between two presence answers. A member out of one seat and into another is one move. */
export function diffPresence(
  prev: { presence: Presence; views: Views },
  next: { presence: Presence; views: Views },
): Intent[] {
  const before = present(prev.presence, prev.views);
  const after = present(next.presence, next.views);
  const outs = [...before].filter(([k]) => !after.has(k)).map(([, v]) => v);
  const ins = [...after].filter(([k]) => !before.has(k)).map(([, v]) => v);
  const intents: Intent[] = [];
  const moved = new Set<string>();
  for (const o of outs) {
    const to = ins.find((i) => i.who.seed === o.who.seed && !moved.has(i.seat));
    if (to) {
      moved.add(to.seat);
      intents.push({ kind: "move", from: o.seat, to: to.seat, who: to.who });
    } else intents.push({ kind: "out", seat: o.seat, who: o.who });
  }
  for (const i of ins)
    if (!moved.has(i.seat)) intents.push({ kind: "in", seat: i.seat, who: i.who });
  return intents;
}

/**
 * The next baseline and the changes since the previous one. The first answer of a room is only a baseline (a member
 * already checked in is shown seated, PRE-04); an unknown answer (undefined) keeps the baseline; a room or layout change
 * resets it (presence can arrive before the new room's layout).
 */
export function presenceStep(
  baseline: Baseline | null,
  input: { roomId: string; layout?: object; presence: Presence | undefined; views: Views },
): { baseline: Baseline | null; intents: Intent[] } {
  const same =
    baseline !== null && baseline.roomId === input.roomId && baseline.layout === input.layout;
  if (input.presence === undefined) return { baseline: same ? baseline : null, intents: [] };
  const next = {
    roomId: input.roomId,
    layout: input.layout,
    presence: input.presence,
    views: input.views,
  };
  return { baseline: next, intents: same ? diffPresence(baseline, next) : [] };
}

/** The animations of one presence change (PRE-07): a walk, or fades when there is no door or path. */
export function planWalk(
  intent: Intent,
  grid: WalkGrid,
  now: number,
  transition: boolean,
): ActiveWalk[] {
  const chair = (seat: string) => grid.spots[seat];
  const rest = (seat: string) => restPose(chair(seat));
  const base = { seed: intent.who.seed, who: intent.who, t0: now };
  const walk = (mode: ActiveWalk["mode"], path: Tile[], v: Partial<ActiveWalk>): ActiveWalk => {
    const w: ActiveWalk = {
      ...base,
      id: base.seed,
      kind: "walk",
      mode,
      path,
      duration: Math.min(MAX_WALK_MS, STEP_MS * (path.length - 1)),
      leadMs: 0,
      tailMs: 0,
      startPose: null,
      endPose: null,
      hideSeat: null,
      ...v,
    };
    if (w.kind === "walk" && transition) {
      w.leadMs = w.startPose?.anim === "sit" ? TRANSITION_MS : 0;
      w.tailMs = w.endPose?.anim === "sit" ? TRANSITION_MS : 0;
      w.duration += w.leadMs + w.tailMs;
    }
    return w;
  };
  const fade = (mode: "in" | "out", seat: string, id: string): ActiveWalk =>
    walk(mode, [chair(seat)], {
      id,
      kind: "fade",
      duration: FADE_MS,
      startPose: rest(seat),
      endPose: rest(seat),
      hideSeat: mode === "in" ? seat : null,
    });

  if (intent.kind === "move") {
    if (!chair(intent.from) || !chair(intent.to)) return [];
    const path = findPath(grid, [chair(intent.from)], chair(intent.to));
    if (path && path.length > 1) {
      return [
        walk("move", path, {
          startPose: rest(intent.from),
          endPose: rest(intent.to),
          hideSeat: intent.to,
        }),
      ];
    }
    return [fade("out", intent.from, `${base.seed}#out`), fade("in", intent.to, `${base.seed}#in`)];
  }
  if (!chair(intent.seat)) return [];
  const door = pathFromDoor(grid, intent.seat);
  if (!door.ok || door.path.length < 2) return [fade(intent.kind, intent.seat, base.seed)];
  if (intent.kind === "in") {
    return [walk("in", door.path, { endPose: rest(intent.seat), hideSeat: intent.seat })];
  }
  return [walk("out", [...door.path].reverse(), { startPose: rest(intent.seat) })];
}

/** Adds the animations of `intents` (replacing a member's running one). Reduced motion shows the end state at once (PRE-07). */
export function startWalks(
  state: WalkState,
  intents: readonly Intent[],
  grid: WalkGrid,
  now: number,
  opts: { reduced: boolean; transition?: boolean },
): WalkState {
  if (opts.reduced) return NO_WALKS;
  let walks = state.walks;
  for (const intent of intents) {
    const added = planWalk(intent, grid, now, opts.transition === true);
    if (added.length === 0) continue;
    const kept = walks.filter((w) => w.seed !== intent.who.seed);
    if (kept.length + added.length > MAX_WALKERS) continue;
    walks = [...kept, ...added];
  }
  return walks === state.walks ? state : { walks };
}

export type WalkFrame = {
  /** Tile units (fractional while walking). */
  x: number;
  y: number;
  /** Stand at the start and end of a walk, the walk frame in between, the rest pose for fades. */
  pose: Pose;
  alpha: number;
  /** Pixels to lift the character, 0 or 1 (a step bob). */
  bob: number;
  done: boolean;
};

/** Where one character is at `now`; time past the end is clamped (a hidden tab). */
export function walkFrame(walk: ActiveWalk, now: number): WalkFrame {
  const t = now - walk.t0;
  const done = walk.duration <= 0 || t >= walk.duration;
  if (walk.kind === "fade") {
    const p = walk.duration <= 0 ? 1 : Math.min(1, Math.max(0, t / walk.duration));
    const at = walk.path[0];
    return {
      x: at.x,
      y: at.y,
      pose: walk.endPose ?? { anim: "sit", dir: "s", frame: 0 },
      alpha: walk.mode === "in" ? p : 1 - p,
      bob: 0,
      done,
    };
  }
  const segments = walk.path.length - 1;
  const trans = (tile: Tile, pose: Pose | null): WalkFrame => ({
    x: tile.x,
    y: tile.y,
    pose: { anim: "trans", dir: pose?.dir ?? "s", frame: 0 },
    alpha: 1,
    bob: 0,
    done: false,
  });
  if (walk.leadMs > 0 && t < walk.leadMs) return trans(walk.path[0], walk.startPose);
  if (walk.tailMs > 0 && !done && t >= walk.duration - walk.tailMs)
    return trans(walk.path[segments], walk.endPose);
  const walkMs = walk.duration - walk.leadMs - walk.tailMs;
  const p = Math.min(1, Math.max(0, (t - walk.leadMs) / walkMs));
  const pos = p * segments;
  const i = Math.min(Math.floor(pos), segments - 1);
  const a = walk.path[i];
  const b = walk.path[i + 1];
  const f = pos - i;
  const dir = walkDir(a, b);
  const stand: Pose = { anim: "stand", dir, frame: 0 };
  let pose: Pose = { anim: "walk", dir, frame: Math.floor(pos * WALK_FRAMES + 0.5) % WALK_FRAMES };
  if (p <= 0 && walk.leadMs === 0) pose = walk.startPose ?? stand;
  if (done) pose = walk.endPose ?? stand;
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    pose,
    alpha: walk.mode === "out" && done ? 0 : 1,
    bob: Math.floor(pos * 2) % 2,
    done,
  };
}

/** The avatar frames of a character at a tile position: the ops `buildDrawList` emits for a seated one, at pixel offsets. */
export function walkerOps(
  manifest: SpriteManifest,
  who: Who,
  pose: Pose,
  x: number,
  y: number,
  bob = 0,
): Extract<DrawOp, { type: "frame" }>[] {
  const look = characterOfView(who, who.seed);
  const keyed =
    pose.anim === "walk" ? { ...pose, frame: walkKeyFrame(manifest, pose.dir, pose.frame) } : pose;
  return toFrameOps(
    characterOps(look, keyed, manifest),
    Math.round(x * TILE),
    Math.round(y * TILE) - bob,
  );
}

/** Seats whose character is still walking in, so the static layer must not draw it yet. */
export function hiddenSeats(state: WalkState): ReadonlySet<string> {
  return new Set(state.walks.flatMap((w) => (w.hideSeat === null ? [] : [w.hideSeat])));
}

/**
 * The presence the static layer draws: hidden seats count as away (a walk-in wins); `vacant` seats of present members
 * draw an empty chair with the monitor on. The same object when both sets are empty.
 */
export function drawPresence(
  presence: Presence | undefined,
  hidden: ReadonlySet<string>,
  vacant: ReadonlySet<string> = EMPTY_SET,
): Readonly<Record<string, DrawnPresence>> | undefined {
  if (!presence || (hidden.size === 0 && vacant.size === 0)) return presence;
  const out: Record<string, DrawnPresence> = { ...presence };
  for (const seat of vacant) if (out[seat] === "present") out[seat] = "vacant";
  for (const seat of hidden) if (seat in out) out[seat] = "away";
  return out;
}

const EMPTY_SET: ReadonlySet<string> = new Set();

/** Everything jumps to its end state. */
export const skipAll = (_state: WalkState): WalkState => NO_WALKS;

/** Only Esc alone skips the walks (PRE-07, OQ-119); not while typing, and clicks, arrows and drags never do. */
export function isSkipEvent(e: {
  type: string;
  key?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  target?: unknown;
}): boolean {
  if (e.type !== "keydown" || e.key !== "Escape") return false;
  if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return false;
  return !isTypingTarget(e.target);
}
