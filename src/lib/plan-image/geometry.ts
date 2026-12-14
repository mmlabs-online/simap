import { fitLongEdge } from "@/lib/chat/image-fit";
import { TILE, type Rect } from "@/lib/sprites/placement";
import { PLAN_IMAGE_LIMITS } from "@/lib/validate/plan-image";

const ok = (n: number) => Number.isFinite(n) && n > 0;

/** The plan image's rectangle in room px: "contain" in the grid area, aspect kept, centred. Null for a bad size. */
export function planRect(gridW: number, gridH: number, imgW: number, imgH: number): Rect | null {
  if (!ok(gridW) || !ok(gridH) || !ok(imgW) || !ok(imgH)) return null;
  const aw = gridW * TILE;
  const ah = gridH * TILE;
  const k = Math.min(aw / imgW, ah / imgH);
  const w = imgW * k;
  const h = imgH * k;
  return { x: (aw - w) / 2, y: (ah - h) / 2, w, h };
}

/** The size to redraw an upload at: long edge at most PLAN_IMAGE_LIMITS.maxPx, never upscaled. */
export const planUploadSize = (w: number, h: number) => fitLongEdge(w, h, PLAN_IMAGE_LIMITS.maxPx);
