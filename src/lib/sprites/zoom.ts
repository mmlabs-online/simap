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

/** The lowest level of the check-in view, which opens each map at its fit-to-screen zoom (D91). */
export const CHECKIN_ZOOM_MIN = 0.1;

/** Every level from `min` (default 1.0) to 4.0 in tenths; built from integer tenths so each equals its literal. */
export function zoomLevels(min: Zoom = ZOOM_MIN): Zoom[] {
  const out: Zoom[] = [];
  for (let t = Math.round(min * 10); t <= ZOOM_MAX * 10; t++) out.push(t / 10);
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

/** The zoom levels (from `min`) whose canvas (rounded as painted) fits the budget for `bounds` (room px). A prefix of `zoomLevels(min)`. */
export function allowedZooms(bounds: { w: number; h: number }, min: Zoom = ZOOM_MIN): Zoom[] {
  return zoomLevels(min).filter((z) => {
    const c = canvasSize(bounds, z);
    return fitsCanvas(c.w, c.h);
  });
}

/**
 * The fit-to-screen zoom (D91): the largest level whose painted canvas fits `frame` in width and height, within
 * the allowed levels (so never above 4.0 or the canvas budget). The lowest allowed level when nothing fits; null
 * for a zero-size frame or bounds, or when no level is allowed.
 */
export function fitZoom(
  bounds: { w: number; h: number },
  frame: { w: number; h: number },
  min: Zoom = CHECKIN_ZOOM_MIN,
): Zoom | null {
  if (bounds.w <= 0 || bounds.h <= 0 || frame.w <= 0 || frame.h <= 0) return null;
  const allowed = allowedZooms(bounds, min);
  if (allowed.length === 0) return null;
  let fit = allowed[0];
  for (const z of allowed) {
    const c = canvasSize(bounds, z);
    if (c.w <= frame.w && c.h <= frame.h) fit = z;
  }
  return fit;
}

/** The lowest level of the check-in stepper and wheel: the lower of 1.0 and the fit zoom (1.0 when unmeasured). */
export function fitFloor(fit: Zoom | null): Zoom {
  return fit === null ? ZOOM_MIN : Math.min(ZOOM_MIN, fit);
}

/**
 * The inner size the map must fit. Width is the scroll frame's `clientWidth`. Below `lg` the frame is
 * content-sized with a `max-height` cap (an empty stage is 0 px tall), so a px `maxHeight` gives the height
 * (minus the borders); otherwise (`none`, from `lg`) the laid-out `clientHeight` is used.
 */
export function frameInner(f: {
  clientWidth: number;
  clientHeight: number;
  offsetHeight: number;
  maxHeight: string;
}): { w: number; h: number } {
  const w = f.clientWidth;
  if (/^\d+(\.\d+)?px$/.test(f.maxHeight)) {
    return { w, h: Math.floor(parseFloat(f.maxHeight)) - (f.offsetHeight - f.clientHeight) };
  }
  return { w, h: f.clientHeight };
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
