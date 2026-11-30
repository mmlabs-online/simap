/** Movement (px) under which a press is still a click, not a drag. */
export const DRAG_THRESHOLD_PX = 4;

type XY = { x: number; y: number };

/** True once the pointer has moved `threshold` px or more from where it went down, on either axis or diagonally. */
export function exceedsDragThreshold(
  start: XY,
  now: XY,
  threshold: number = DRAG_THRESHOLD_PX,
): boolean {
  return Math.hypot(now.x - start.x, now.y - start.y) >= threshold;
}

const clamp = (v: number, hi: number) => Math.max(0, Math.min(v, hi));

/** The scroll position for a drag: the content follows the pointer, clamped to `0..max` (a max below 0 gives 0). */
export function panScroll(a: {
  start: { left: number; top: number };
  origin: XY;
  pointer: XY;
  max: { left: number; top: number };
}): { left: number; top: number } {
  return {
    left: clamp(a.start.left - (a.pointer.x - a.origin.x), a.max.left),
    top: clamp(a.start.top - (a.pointer.y - a.origin.y), a.max.top),
  };
}
