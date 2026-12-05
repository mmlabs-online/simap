/** Camera easing math (GAME-012, VIS-05). Pure: the DOM wiring is `useCameraEase`. */

/** How long a zoom or pan ease lasts. */
export const EASE_MS = 180;

/** Fast start, soft landing; clamps `t` to 0..1. */
export function easeOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - (1 - c) ** 3;
}

/** Linear progress 0..1 of an ease; a zero duration is done at once. */
export function easeProgress(elapsed: number, duration: number): number {
  if (!(duration > 0)) return 1;
  return Math.min(1, Math.max(0, elapsed / duration));
}

/** The stage scale an ease to `to` starts at, so the stage looks as it did at `fromVisual`. */
export function zoomEaseStart(a: { fromVisual: number; to: number }): number {
  return a.fromVisual / a.to;
}

/** The stage scale at eased progress `k` (0..1); exactly 1 once done, so the rest state is the plain layout. */
export function easeScaleAt(s0: number, k: number): number {
  if (k >= 1) return 1;
  return s0 + (1 - s0) * k;
}

/**
 * One axis of the stage transform origin that keeps the anchor still while the stage scales from 1/ratio to 1.
 * `before`/`after` are the frame's scroll before and after the zoom committed (ratio = new zoom / old zoom).
 * Unanchored (scroll unchanged) gives 0; ratio 1 gives 0.
 */
export function easeOrigin(a: { before: number; after: number; ratio: number }): number {
  if (a.ratio === 1) return 0;
  return ((a.after - a.before) * a.ratio) / (a.ratio - 1);
}

/** The scroll a pan input moves to: `current + delta`, whole pixels, clamped to 0..max. */
export function panTarget(a: { current: number; delta: number; max: number }): number {
  return Math.min(Math.max(0, a.max), Math.max(0, Math.round(a.current + a.delta)));
}

/** The scroll at eased progress `k` (0..1): a whole pixel every frame, exactly `to` once done. */
export function panAt(a: { from: number; to: number; k: number }): number {
  if (a.k >= 1) return a.to;
  return Math.round(a.from + (a.to - a.from) * a.k);
}

export const KEY_PAN_PX = 40;
const PAGE_FRACTION = 0.875;

/** The pan a key on the focused map makes, or null for other keys. Home/End go to the ends (infinite, then clamped). */
export function keyPanDelta(
  key: string,
  client: { w: number; h: number },
): { x: number; y: number } | null {
  switch (key) {
    case "ArrowLeft":
      return { x: -KEY_PAN_PX, y: 0 };
    case "ArrowRight":
      return { x: KEY_PAN_PX, y: 0 };
    case "ArrowUp":
      return { x: 0, y: -KEY_PAN_PX };
    case "ArrowDown":
      return { x: 0, y: KEY_PAN_PX };
    case "PageUp":
      return { x: 0, y: -client.h * PAGE_FRACTION };
    case "PageDown":
      return { x: 0, y: client.h * PAGE_FRACTION };
    case "Home":
      return { x: 0, y: -Infinity };
    case "End":
      return { x: 0, y: Infinity };
    default:
      return null;
  }
}
