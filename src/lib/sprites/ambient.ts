import type { AmbientItem, DrawOp, Rect } from "./placement";
import type { SpriteManifest } from "./types";

type FrameOp = Extract<DrawOp, { type: "frame" }>;

/** A glow drawn over a lit monitor's screen rect by the overlay canvas (no atlas frame). */
export type PulseOp = { type: "pulse" } & Rect;

/** Every ambient frame changes on this global grid, so ambient animation alone never repaints more than 8 times a second. */
export const AMBIENT_TICK_MS = 125;

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** The frame index of an item at `now`: `ms` per frame (at least one tick), a whole number of ticks of phase from `seed`. */
export function ambientIndex(n: number, ms: number, now: number, seed: number): number {
  const k = Math.max(1, Math.floor(ms / AMBIENT_TICK_MS));
  const tick = Math.floor(now / AMBIENT_TICK_MS);
  return mod(Math.floor((tick + mod(seed, n * k)) / k), n);
}

/** Changes exactly when some item shows a different frame, so the overlay repaints only then. */
export function ambientFrameKey(items: readonly AmbientItem[], now: number): string {
  return items.map((i) => ambientIndex(i.n, i.ms, now, i.seed)).join(",");
}

/** The ambient ops at `now`, as painters for the overlay canvas. A frame key missing from the manifest is skipped. */
export function ambientPainters(
  items: readonly AmbientItem[],
  now: number,
  manifest: SpriteManifest,
): { id: string; baseY: number; ops: (FrameOp | PulseOp)[]; alpha: number }[] {
  const out: { id: string; baseY: number; ops: (FrameOp | PulseOp)[]; alpha: number }[] = [];
  for (const i of items) {
    const index = ambientIndex(i.n, i.ms, now, i.seed);
    if (i.kind === "pulse") {
      if (index === 1)
        out.push({
          id: i.id,
          baseY: i.baseY,
          ops: [{ type: "pulse", x: i.x, y: i.y, w: i.w, h: i.h }],
          alpha: 1,
        });
      continue;
    }
    const key = i.keys[index];
    const f = manifest.frames[key];
    if (!f) continue;
    out.push({
      id: i.id,
      baseY: i.baseY,
      ops: [{ type: "frame", layer: "overlay", key, tint: null, x: i.x, y: i.y, w: f.w, h: f.h }],
      alpha: 1,
    });
  }
  return out;
}

/** Whether ambient animation may run at all: presence view, motion allowed, overlay paint working. */
export function ambientOn(o: {
  presenceView: boolean;
  reduced: boolean;
  failed: boolean;
}): boolean {
  return o.presenceView && !o.reduced && !o.failed;
}

/** The timer runs only while an ambient item is on the map and the tab is visible. */
export function ambientTicking(o: { items: number; hidden: boolean }): boolean {
  return o.items > 0 && !o.hidden;
}
