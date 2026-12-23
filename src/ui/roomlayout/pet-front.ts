import { frontProfile, type Front } from "@/lib/sprites/silhouette";
import { frameSource } from "./frame-source";
import type { Atlas } from "./loadAtlas";

/** Kept as long as the image lives. Only the fighters' frames get in: a few keys per pet. */
const cache = new WeakMap<object, Map<string, Front | null>>();

const defaultCanvas = () => document.createElement("canvas");

/** The visible front of a pet frame, read once per image and key; null when its pixels cannot be read. */
export function petFront(
  atlas: Atlas,
  key: string,
  createCanvas: () => HTMLCanvasElement = defaultCanvas,
): Front | null {
  const src = frameSource(atlas, key);
  if (!src) return null;
  const { frame, image } = src;
  let fronts = cache.get(image);
  if (!fronts) cache.set(image, (fronts = new Map()));
  const hit = fronts.get(key);
  if (hit !== undefined) return hit;
  let front: Front | null = null;
  try {
    const canvas = createCanvas();
    canvas.width = frame.w;
    canvas.height = frame.h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
    front = frontProfile(ctx.getImageData(0, 0, frame.w, frame.h).data, frame.w, frame.h);
  } catch {
    // No context or unreadable pixels: stays null and is not tried again.
  }
  fronts.set(key, front);
  return front;
}
