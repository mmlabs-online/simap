import { characterOps, toFrameOps, type Pose } from "./character";
import { ambientIndex } from "./ambient";
import { fnv1a } from "./avatar";
import { isAsleep, ZZZ_FRAMES, ZZZ_FRAME_MS, type PetRest } from "./pet";
import { TILE, type DrawOp, type IdleSeat } from "./placement";
import type { SeatShape } from "@/lib/seat-sets/shape";
import type { Direction, SpriteManifest } from "./types";
import { wavingPose, type Wave } from "./wave";

type FrameOp = Extract<DrawOp, { type: "frame" }>;

/** VIS-02 timing: type frames of 250 ms, eyes closed for 150 ms, and the coarse tick of the overlay timer. */
export const TYPE_FRAME_MS = 250;
export const BLINK_MS = 150;
export const IDLE_TICK_MS = 50;

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** A 32-bit avalanche of `seed` and `salt`, so the cycle lengths and phases of one character are independent. */
function mix(seed: number, salt: number): number {
  let h = (seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** Typing: a burst of 8-16 frames of 250 ms (frame 1 on every other one), then 1-4 s at frame 0; phase and lengths per seed. */
export function typeFrame(now: number, seed: number): 0 | 1 {
  const burst = TYPE_FRAME_MS * (8 + (mix(seed, 1) % 9));
  const pause = 1000 + (mix(seed, 2) % 3001);
  const cycle = burst + pause;
  const t = mod(Math.floor(now) + (mix(seed, 3) % cycle), cycle);
  return t < burst && Math.floor(t / TYPE_FRAME_MS) % 2 === 1 ? 1 : 0;
}

/** Eyes closed for 150 ms once every 3-6 s; the interval and phase come from the seed. */
export function blinkOn(now: number, seed: number): boolean {
  const every = 3000 + (mix(seed, 4) % 3001);
  return mod(Math.floor(now) + (mix(seed, 5) % every), every) < BLINK_MS;
}

/** The idle pose of a present character: `type` at a desk and chair, `sit` at a chair only, `stand` at a desk only; all blink. */
export function idlePose(mode: SeatShape["mode"], dir: Direction, now: number, seed: number): Pose {
  const blink = blinkOn(now, seed);
  if (mode === "desk_chair") return { anim: "type", dir, frame: typeFrame(now, seed), blink };
  return { anim: mode === "chair" ? "sit" : "stand", dir, frame: 0, blink };
}

/** The idle seats' avatar ops at `now`, as painters for the overlay canvas (each mask: what covers the seat, and its desk when it faces the viewer). */
export function idlePainters(
  idle: readonly IdleSeat[],
  now: number,
  manifest: SpriteManifest,
  waves?: ReadonlyMap<string, Wave>,
): { id: string; baseY: number; ops: FrameOp[]; alpha: number; mask: DrawOp[] }[] {
  return idle.map((s) => ({
    id: s.seatId,
    baseY: s.y + TILE,
    ops: toFrameOps(
      characterOps(
        s.look,
        wavingPose(
          idlePose(s.mode, s.dir, now, s.seed),
          s.look,
          manifest,
          waves?.get(s.seatId),
          now,
        ),
        manifest,
      ),
      s.x,
      s.y,
    ),
    alpha: 1,
    mask: s.mask,
  }));
}

/** Changes exactly when some idle seat shows a different frame, so the overlay repaints only then. */
export function idleFrameKey(idle: readonly IdleSeat[], now: number): string {
  return idle
    .map(
      (s) =>
        `${s.mode === "desk_chair" ? typeFrame(now, s.seed) : 0}${blinkOn(now, s.seed) ? 1 : 0}`,
    )
    .join(",");
}

/** Changes exactly when a pet falls asleep or its "zzz" shows another frame (a 125 ms grid), so the overlay repaints only then. */
export function petFrameKey(
  pets: readonly PetRest[],
  since: ReadonlyMap<string, number> | undefined,
  now: number,
): string {
  return pets
    .map((p) =>
      isAsleep(since, p, now)
        ? `z${ambientIndex(ZZZ_FRAMES, ZZZ_FRAME_MS, now, fnv1a(p.memberId))}`
        : "a",
    )
    .join(",");
}

/** Whether the idle animation may run at all: presence view, motion allowed, overlay paint working. */
export function idleOn(o: { presenceView: boolean; reduced: boolean; failed: boolean }): boolean {
  return o.presenceView && !o.reduced && !o.failed;
}

/** The timer runs only while an idle seat is on the map and the tab is visible. */
export function idleTicking(o: { seats: number; hidden: boolean }): boolean {
  return o.seats > 0 && !o.hidden;
}

/** True when there are walks and all of them have ended. */
export function walksDone(frames: readonly { done: boolean }[]): boolean {
  return frames.length > 0 && frames.every((f) => f.done);
}
