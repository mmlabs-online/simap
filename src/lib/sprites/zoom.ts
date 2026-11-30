import { ZOOM_LEVELS, type Zoom } from "./layout";

/** Canvas budget: the iOS Safari area limit (16,777,216 px, about 67 MB of RGBA) and a side limit. */
export const MAX_CANVAS_AREA = 16_777_216;
export const MAX_CANVAS_SIDE = 8_192;

/** True when a canvas of `w` x `h` device pixels is inside the budget. */
export function fitsCanvas(w: number, h: number): boolean {
  return w > 0 && h > 0 && w <= MAX_CANVAS_SIDE && h <= MAX_CANVAS_SIDE && w * h <= MAX_CANVAS_AREA;
}

/** The zoom levels whose canvas fits the budget for a map of `bounds` (room px). Always a prefix of `ZOOM_LEVELS`. */
export function allowedZooms(bounds: { w: number; h: number }): Zoom[] {
  return ZOOM_LEVELS.filter((z) => fitsCanvas(bounds.w * z, bounds.h * z));
}

/** The largest allowed level at or below `requested`, else the smallest allowed, else null. */
export function clampZoom(requested: number, allowed: readonly Zoom[]): Zoom | null {
  if (allowed.length === 0) return null;
  const below = allowed.filter((z) => z <= requested);
  return below.length > 0 ? below[below.length - 1] : allowed[0];
}

/** The next lower (-1) or higher (1) allowed level than `zoom`, or null at the end or when none is allowed. */
export function stepZoom(zoom: Zoom, allowed: readonly Zoom[], dir: -1 | 1): Zoom | null {
  const sorted = [...allowed].sort((a, b) => a - b);
  if (dir === -1) {
    const lower = sorted.filter((z) => z < zoom);
    return lower.length > 0 ? lower[lower.length - 1] : null;
  }
  return sorted.find((z) => z > zoom) ?? null;
}

/** Minimum time between two wheel-driven zoom steps, so one trackpad pinch moves one level. */
export const WHEEL_STEP_MS = 150;

/** The level a Ctrl/Cmd wheel moves to: wheel up (deltaY < 0) = in, down = out; null at the ends or for no delta. */
export function wheelZoomStep(zoom: Zoom, allowed: readonly Zoom[], deltaY: number): Zoom | null {
  if (deltaY === 0 || Number.isNaN(deltaY)) return null;
  return stepZoom(zoom, allowed, deltaY < 0 ? 1 : -1);
}

/** True when a step at `now` may run: no step yet, or at least `intervalMs` since the last one (`lastAt`). */
export function wheelGate(lastAt: number | null, now: number, intervalMs = WHEEL_STEP_MS): boolean {
  return lastAt === null || now - lastAt >= intervalMs;
}

/**
 * The frame scroll that keeps the content point under `pointer` (relative to the frame's padding box) in place
 * when the zoom goes from `from` to `to`. Clamped at 0; the browser clamps the maximum.
 */
export function anchorScroll(a: {
  scroll: { left: number; top: number };
  pointer: { x: number; y: number };
  from: number;
  to: number;
}): { left: number; top: number } {
  const { scroll, pointer, from, to } = a;
  if (from === to) return { left: scroll.left, top: scroll.top };
  return {
    left: Math.max(0, ((scroll.left + pointer.x) / from) * to - pointer.x),
    top: Math.max(0, ((scroll.top + pointer.y) / from) * to - pointer.y),
  };
}
