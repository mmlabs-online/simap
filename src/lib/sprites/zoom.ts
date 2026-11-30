import type { Zoom } from "./layout";
import type { Rect } from "./placement";

/** Canvas budget: the iOS Safari area limit (16,777,216 px, about 67 MB of RGBA) and a side limit. */
export const MAX_CANVAS_AREA = 16_777_216;
export const MAX_CANVAS_SIDE = 8_192;

/** True when a canvas of `w` x `h` device pixels is inside the budget. */
export function fitsCanvas(w: number, h: number): boolean {
  return w > 0 && h > 0 && w <= MAX_CANVAS_SIDE && h <= MAX_CANVAS_SIDE && w * h <= MAX_CANVAS_AREA;
}

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;
export const ZOOM_STEP = 0.1;

/** Round to one decimal (the zoom step), so 1.1 + 0.1 is exactly 1.2. */
export function roundZoom(z: number): Zoom {
  return Math.round(z * 10) / 10;
}

/** Every level from 1.0 to 4.0 in tenths; built from integer tenths so each equals its literal. */
export function zoomLevels(): Zoom[] {
  const out: Zoom[] = [];
  for (let t = ZOOM_MIN * 10; t <= ZOOM_MAX * 10; t++) out.push(t / 10);
  return out;
}

/** Canvas backing size in whole pixels for a map of `bounds` (room px) at `zoom`. */
export function canvasSize(bounds: { w: number; h: number }, zoom: Zoom): { w: number; h: number } {
  return { w: Math.round(bounds.w * zoom), h: Math.round(bounds.h * zoom) };
}

/** The screen pixel of room coordinate `px` on a canvas starting at `origin`; neighbours share edges. */
export function screenEdge(px: number, origin: number, zoom: Zoom): number {
  return Math.round((px - origin) * zoom);
}

/** A room-pixel rect as a whole-pixel screen box on a canvas starting at `bounds`. */
export function screenRect(
  rect: Rect,
  bounds: { x: number; y: number },
  zoom: Zoom,
): { left: number; top: number; width: number; height: number } {
  const left = screenEdge(rect.x, bounds.x, zoom);
  const top = screenEdge(rect.y, bounds.y, zoom);
  return {
    left,
    top,
    width: screenEdge(rect.x + rect.w, bounds.x, zoom) - left,
    height: screenEdge(rect.y + rect.h, bounds.y, zoom) - top,
  };
}

/** One-decimal label of a zoom level ("1.0", "1.3"). */
export function formatZoom(z: Zoom): string {
  return z.toFixed(1);
}

/** The zoom levels whose canvas (rounded as painted) fits the budget for `bounds` (room px). A prefix of `zoomLevels()`. */
export function allowedZooms(bounds: { w: number; h: number }): Zoom[] {
  return zoomLevels().filter((z) => {
    const c = canvasSize(bounds, z);
    return fitsCanvas(c.w, c.h);
  });
}

/** True when the budget stops the zoom before the maximum. */
export function isZoomLimited(allowed: readonly Zoom[]): boolean {
  return allowed.length === 0 || allowed[allowed.length - 1] < ZOOM_MAX;
}

/** The largest allowed level at or below `requested`, else the smallest allowed, else null. */
export function clampZoom(requested: number, allowed: readonly Zoom[]): Zoom | null {
  if (allowed.length === 0) return null;
  const r = Math.floor(requested * 10 + 1e-6) / 10; // largest tenth at or below, float noise tolerated
  const below = allowed.filter((z) => z <= r);
  return below.length > 0 ? below[below.length - 1] : allowed[0];
}

/** The next lower (-1) or higher (1) allowed level than `zoom`, or null at the end or when none is allowed. */
export function stepZoom(zoom: Zoom, allowed: readonly Zoom[], dir: -1 | 1): Zoom | null {
  const sorted = [...allowed].sort((a, b) => a - b);
  const at = roundZoom(zoom);
  if (dir === -1) {
    const lower = sorted.filter((z) => z < at);
    return lower.length > 0 ? lower[lower.length - 1] : null;
  }
  return sorted.find((z) => z > at) ?? null;
}

/** Minimum time between two wheel-driven zoom steps, so one trackpad pinch moves one 0.1 level. */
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
