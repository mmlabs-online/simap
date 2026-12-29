import type { PulseOp } from "@/lib/sprites/ambient";
import type { PixelOp } from "@/lib/sprites/pet";
import type { DrawList, DrawOp, Rect } from "@/lib/sprites/placement";
import { INDEX_COLOURS, rampFor, remapRgba } from "@/lib/sprites/palette";
import type { SeatView } from "@/lib/sprites/layout";
import { LABEL_LINE_H, LABEL_PAD, seatLabels } from "@/lib/sprites/export";
import { canvasSize, fitsCanvas, screenRect } from "@/lib/sprites/zoom";
import { frameSource } from "./frame-source";
import { STATUS_DOT } from "@/lib/sprites/overlay";
import type { Atlas } from "./loadAtlas";

const SHADOW_FILL = "rgba(32,42,58,.18)";
/** The ambient monitor pulse (style guide section 3 glare `#d6e8ff`). */
export const PULSE_FILL = "rgba(214,232,255,.35)";
const SCREEN_FILL = "rgba(125,211,252,.7)";
const PLACEHOLDER_FILL = "#c9ccd1";
const PLACEHOLDER_LINE = "#8a8f98";

/** Recoloured frames kept per atlas image; the least recently used one is dropped beyond this. */
export const TINT_CACHE_CAP = 512;

const tintCaches = new WeakMap<object, Map<string, HTMLCanvasElement>>();

const defaultCanvas = () => document.createElement("canvas");

/**
 * A frame with its three index colours remapped to the ramp of `hex` (other pixels keep their colour), or a plain
 * copy for a null or invalid colour. If the pixels cannot be read, falls back to a multiply. Cached per atlas (LRU).
 */
export function tintedFrame(
  atlas: Atlas,
  key: string,
  hex: string | null,
  createCanvas: () => HTMLCanvasElement = defaultCanvas,
): HTMLCanvasElement | null {
  const src = frameSource(atlas, key);
  if (!src) return null;
  const { frame, image } = src;
  let cache = tintCaches.get(image);
  if (!cache) {
    cache = new Map();
    tintCaches.set(image, cache);
  }
  const id = `${key}|${hex ?? ""}`;
  const hit = cache.get(id);
  if (hit) {
    cache.delete(id);
    cache.set(id, hit);
    return hit;
  }
  const out = createCanvas();
  out.width = frame.w;
  out.height = frame.h;
  const ctx = out.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
  const ramp = hex ? rampFor(hex) : null;
  if (hex && ramp) {
    try {
      const img = ctx.getImageData(0, 0, frame.w, frame.h);
      if (!img?.data) throw new Error("no pixel data");
      remapRgba(img.data, INDEX_COLOURS, ramp);
      ctx.putImageData(img, 0, 0);
    } catch {
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = hex;
      ctx.fillRect(0, 0, frame.w, frame.h);
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
      ctx.globalCompositeOperation = "source-over";
    }
  }
  cache.set(id, out);
  if (cache.size > TINT_CACHE_CAP) cache.delete(cache.keys().next().value!);
  return out;
}

/** True when the source is wider than the op box, so drawing it is a downscale (D68). */
export function smoothFor(src: CanvasImageSource, w: number): boolean {
  const s = src as { naturalWidth?: unknown; width?: unknown };
  const natural =
    typeof s.naturalWidth === "number" ? s.naturalWidth : typeof s.width === "number" ? s.width : 0;
  return natural > w;
}

/** The editor's plan image background (LAY-08 phase 2): room-px rect, drawn at `alpha` (0 to 1). */
export type PlanPaint = { src: CanvasImageSource; rect: Rect; alpha: number };

/**
 * Draws the list at `zoom` (tenths, D88). Every op is drawn in device space at its whole-pixel `screenRect`, so
 * neighbouring tiles share edges and nothing is antialiased. Returns false when the canvas is over the budget, did
 * not take the size, or has no 2D context.
 */
export function paintRoom(
  canvas: HTMLCanvasElement,
  atlas: Atlas,
  list: DrawList,
  zoom: number,
  createCanvas: () => HTMLCanvasElement = defaultCanvas,
  images: (src: string, version: number) => CanvasImageSource | null = () => null,
  plan?: PlanPaint,
): boolean {
  // Resizing resets the context state, so size first and set smoothing after.
  const { w, h } = canvasSize(list.bounds, zoom);
  if (!fitsCanvas(w, h)) return false;
  canvas.width = w;
  canvas.height = h;
  if (canvas.width !== w || canvas.height !== h) return false;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.imageSmoothingEnabled = false;
  const { bounds } = list;
  // The plan goes above the floor layer and below everything else; ops are sorted floor first.
  let planPending = !!plan && plan.alpha > 0;
  const drawPlan = () => {
    planPending = false;
    const d = screenRect(plan!.rect, bounds, zoom);
    ctx.save();
    ctx.globalAlpha = plan!.alpha;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(plan!.src, d.left, d.top, d.width, d.height);
    ctx.restore();
  };
  for (const op of list.ops) {
    if (planPending && op.layer !== "floor") drawPlan();
    if (op.type === "outline") {
      drawOutline(ctx, op, bounds, zoom);
      continue;
    }
    if (op.type === "shadow" || op.type === "screen") {
      const d = screenRect(op, bounds, zoom);
      ctx.fillStyle = op.type === "shadow" ? SHADOW_FILL : SCREEN_FILL;
      ctx.fillRect(d.left, d.top, d.width, d.height);
      continue;
    }
    if (op.type === "image") {
      const src = images(op.src, op.version);
      if (src) {
        const d = screenRect(op, bounds, zoom);
        const smooth = smoothFor(src, op.w);
        if (smooth) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
        }
        ctx.drawImage(src, d.left, d.top, d.width, d.height);
        if (smooth) ctx.imageSmoothingEnabled = false;
      }
      continue;
    }
    if (op.type === "placeholder") {
      // A neutral square with an outline and one hatch; painted in device space, not from the atlas.
      const d = screenRect(op, bounds, zoom);
      ctx.fillStyle = PLACEHOLDER_FILL;
      ctx.fillRect(d.left, d.top, d.width, d.height);
      const lw = Math.max(1, Math.round(zoom));
      ctx.strokeStyle = PLACEHOLDER_LINE;
      ctx.lineWidth = lw;
      ctx.strokeRect(d.left + lw / 2, d.top + lw / 2, d.width - lw, d.height - lw);
      ctx.beginPath();
      ctx.moveTo(d.left, d.top + d.height);
      ctx.lineTo(d.left + d.width, d.top);
      ctx.stroke();
      continue;
    }
    drawFrameOp(ctx, atlas, op, bounds, zoom, createCanvas);
  }
  if (planPending) drawPlan();
  return true;
}

/** The room as `paintRoom` draws it plus a label plate (seat code, occupant name) under every seat, for the PNG export. */
export function paintExport(
  canvas: HTMLCanvasElement,
  atlas: Atlas,
  list: DrawList,
  zoom: number,
  views: Readonly<Record<string, SeatView>>,
  images: (src: string, version: number) => CanvasImageSource | null = () => null,
): boolean {
  if (!paintRoom(canvas, atlas, list, zoom, undefined, images)) return false;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.font = "12px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const l of seatLabels(list.seats, views, list.bounds, zoom)) {
    ctx.fillStyle = "rgba(255,255,255,.9)";
    ctx.fillRect(l.left, l.top, l.w, l.h);
    ctx.fillStyle = "#202a3a";
    const cx = l.left + l.w / 2;
    ctx.fillText(l.code, cx, l.top + LABEL_PAD + LABEL_LINE_H / 2, l.w);
    if (l.name) ctx.fillText(l.name, cx, l.top + LABEL_PAD + LABEL_LINE_H * 1.5, l.w);
  }
  return true;
}

type FrameOp = Extract<DrawOp, { type: "frame" }>;

/** The "zzz" glyph's tones: the name tag's ink and paper, so it reads on light and dark floors. */
const PIXEL_INK = "#202a3a";
const PIXEL_PAPER = "#eef1f5";

/** The "mine" seat outline: four non-overlapping edge rects at `OUTLINE_ALPHA`, so the see-through teal never doubles at the corners. */
function drawOutline(ctx: CanvasRenderingContext2D, op: Rect, bounds: Rect, zoom: number): void {
  const d = screenRect(op, bounds, zoom);
  const lw = Math.max(
    1,
    Math.min(Math.max(1, Math.round(2 * zoom)), Math.floor(d.width / 2), Math.floor(d.height / 2)),
  );
  ctx.save();
  ctx.globalAlpha = OUTLINE_ALPHA;
  ctx.fillStyle = STATUS_DOT.mine;
  ctx.fillRect(d.left, d.top, d.width, lw);
  ctx.fillRect(d.left, d.top + d.height - lw, d.width, lw);
  if (d.height - 2 * lw > 0) {
    ctx.fillRect(d.left, d.top + lw, lw, d.height - 2 * lw);
    ctx.fillRect(d.left + d.width - lw, d.top + lw, lw, d.height - 2 * lw);
  }
  ctx.restore();
}

/** Opacity of the `outline` op (the "mine" seat highlight, LAY-06, D150): a faint teal outline, no fill. */
export const OUTLINE_ALPHA = 0.2;

/** One atlas frame, tinted when the op has a tint. A key missing from the atlas draws nothing. */
function drawFrameOp(
  ctx: CanvasRenderingContext2D,
  atlas: Atlas,
  op: FrameOp,
  bounds: Rect,
  zoom: number,
  createCanvas: () => HTMLCanvasElement,
): void {
  const src = frameSource(atlas, op.key);
  if (!src) return;
  const { frame, image } = src;
  const d = screenRect({ x: op.x, y: op.y, w: frame.w, h: frame.h }, bounds, zoom);
  if (op.tint) {
    const tinted = tintedFrame(atlas, op.key, op.tint, createCanvas);
    if (tinted) drawBox(ctx, tinted, [0, 0, frame.w, frame.h], d, op.flip === true);
  } else {
    drawBox(ctx, image, [frame.x, frame.y, frame.w, frame.h], d, op.flip === true);
  }
}

/** Draws a source rect into the whole-pixel box `d`; `flip` mirrors it inside the box (integer translate, no resample). */
function drawBox(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource,
  [sx, sy, sw, sh]: [number, number, number, number],
  d: { left: number; top: number; width: number; height: number },
  flip: boolean,
): void {
  if (!flip) {
    ctx.drawImage(src, sx, sy, sw, sh, d.left, d.top, d.width, d.height);
    return;
  }
  ctx.save();
  ctx.translate(d.left + d.width, d.top);
  ctx.scale(-1, 1);
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, d.width, d.height);
  ctx.restore();
}

/** Erases the pixels of `mask` (furniture in front of a character): frames and loaded images by their silhouette, placeholders and unloaded images by their box. */
export function eraseMask(
  ctx: CanvasRenderingContext2D,
  atlas: Atlas,
  mask: readonly DrawOp[],
  bounds: Rect,
  zoom: number,
  createCanvas: () => HTMLCanvasElement,
  images: (src: string, version: number) => CanvasImageSource | null,
): void {
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-out";
  for (const op of mask) {
    if (op.type === "frame") drawFrameOp(ctx, atlas, op, bounds, zoom, createCanvas);
    else if (op.type === "image" || op.type === "placeholder") {
      const d = screenRect(op, bounds, zoom);
      const src = op.type === "image" ? images(op.src, op.version) : null;
      if (src) ctx.drawImage(src, d.left, d.top, d.width, d.height);
      else ctx.fillRect(d.left, d.top, d.width, d.height);
    }
  }
  ctx.globalCompositeOperation = "source-over";
}

/**
 * Draws the walking characters on their own canvas, over the room at the same zoom and origin. The canvas is resized
 * only when its size changed (a resize clears it anyway), then cleared. Returns false over the canvas budget or
 * without a 2D context.
 */
export function paintWalkers(
  canvas: HTMLCanvasElement,
  atlas: Atlas,
  bounds: Rect,
  zoom: number,
  walkers: readonly {
    ops: readonly (FrameOp | PulseOp | PixelOp)[];
    alpha: number;
    mask?: readonly DrawOp[];
  }[],
  createCanvas: () => HTMLCanvasElement = defaultCanvas,
  opts: {
    /** Ops drawn over the character pixels only, after every painter (outline, seat state frames). */
    top?: readonly DrawOp[];
    /** Loaded custom images, to erase them by silhouette. */
    images?: (src: string, version: number) => CanvasImageSource | null;
  } = {},
): boolean {
  const images = opts.images ?? (() => null);
  const { w, h } = canvasSize(bounds, zoom);
  if (!fitsCanvas(w, h)) return false;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    if (canvas.width !== w || canvas.height !== h) return false;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false;
  for (const walker of walkers) {
    ctx.globalAlpha = walker.alpha;
    for (const op of walker.ops) {
      if (op.type === "pulse") {
        const d = screenRect(op, bounds, zoom);
        ctx.fillStyle = PULSE_FILL;
        ctx.fillRect(d.left, d.top, d.width, d.height);
      } else if (op.type === "pixel") {
        const d = screenRect(op, bounds, zoom);
        ctx.fillStyle = op.tone === "ink" ? PIXEL_INK : PIXEL_PAPER;
        ctx.fillRect(d.left, d.top, d.width, d.height);
      } else drawFrameOp(ctx, atlas, op, bounds, zoom, createCanvas);
    }
    if (walker.mask?.length) eraseMask(ctx, atlas, walker.mask, bounds, zoom, createCanvas, images);
  }
  ctx.globalAlpha = 1;
  if (opts.top?.length) {
    ctx.globalCompositeOperation = "source-atop";
    for (const op of opts.top) {
      if (op.type === "outline") drawOutline(ctx, op, bounds, zoom);
      else if (op.type === "frame") drawFrameOp(ctx, atlas, op, bounds, zoom, createCanvas);
    }
    ctx.globalCompositeOperation = "source-over";
  }
  return true;
}
