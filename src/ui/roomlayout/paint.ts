import type { DrawList, DrawOp, Rect } from "@/lib/sprites/placement";
import { canvasSize, fitsCanvas, screenRect } from "@/lib/sprites/zoom";
import type { Atlas } from "./loadAtlas";

const SHADOW_FILL = "rgba(32,42,58,.18)";
const SCREEN_FILL = "rgba(125,211,252,.7)";
const PLACEHOLDER_FILL = "#c9ccd1";
const PLACEHOLDER_LINE = "#8a8f98";

const tintCaches = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>();

const defaultCanvas = () => document.createElement("canvas");

/** A grey frame recoloured with `hex` (multiply, then keep only the frame pixels). Cached per atlas. */
export function tintedFrame(
  atlas: Atlas,
  key: string,
  hex: string,
  createCanvas: () => HTMLCanvasElement = defaultCanvas,
): HTMLCanvasElement | null {
  const frame = atlas.manifest.frames[key];
  if (!frame) return null;
  let cache = tintCaches.get(atlas.image);
  if (!cache) {
    cache = new Map();
    tintCaches.set(atlas.image, cache);
  }
  const id = `${key}|${hex}`;
  const hit = cache.get(id);
  if (hit) return hit;
  const out = createCanvas();
  out.width = frame.w;
  out.height = frame.h;
  const ctx = out.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(atlas.image, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, frame.w, frame.h);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(atlas.image, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
  ctx.globalCompositeOperation = "source-over";
  cache.set(id, out);
  return out;
}

/** True when the source is wider than the op box, so drawing it is a downscale (D68). */
export function smoothFor(src: CanvasImageSource, w: number): boolean {
  const s = src as { naturalWidth?: unknown; width?: unknown };
  const natural =
    typeof s.naturalWidth === "number" ? s.naturalWidth : typeof s.width === "number" ? s.width : 0;
  return natural > w;
}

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
  for (const op of list.ops) {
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
  return true;
}

type FrameOp = Extract<DrawOp, { type: "frame" }>;

/**
 * Opacity of `*.tint` frames (the "mine" seat highlight, LAY-06). The sprite is a solid block, so it is drawn see-through
 * to tint the desk instead of covering it.
 */
export const TINT_ALPHA = 0.3;

/** One atlas frame, tinted when the op has a tint. A key missing from the atlas draws nothing. */
function drawFrameOp(
  ctx: CanvasRenderingContext2D,
  atlas: Atlas,
  op: FrameOp,
  bounds: Rect,
  zoom: number,
  createCanvas: () => HTMLCanvasElement,
): void {
  const frame = atlas.manifest.frames[op.key];
  if (!frame) return;
  const d = screenRect({ x: op.x, y: op.y, w: frame.w, h: frame.h }, bounds, zoom);
  if (op.key.endsWith(".tint")) {
    ctx.save();
    ctx.globalAlpha = TINT_ALPHA;
    ctx.drawImage(
      atlas.image,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
      d.left,
      d.top,
      d.width,
      d.height,
    );
    ctx.restore();
  } else if (op.tint) {
    const tinted = tintedFrame(atlas, op.key, op.tint, createCanvas);
    if (tinted) ctx.drawImage(tinted, 0, 0, frame.w, frame.h, d.left, d.top, d.width, d.height);
  } else {
    ctx.drawImage(
      atlas.image,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
      d.left,
      d.top,
      d.width,
      d.height,
    );
  }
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
  walkers: readonly { ops: readonly FrameOp[]; alpha: number }[],
  createCanvas: () => HTMLCanvasElement = defaultCanvas,
): boolean {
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
    for (const op of walker.ops) drawFrameOp(ctx, atlas, op, bounds, zoom, createCanvas);
  }
  ctx.globalAlpha = 1;
  return true;
}
