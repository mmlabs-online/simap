import { JPEG_QUALITIES } from "@/lib/photo-crop";
import { CHAT_IMAGE_LIMITS } from "@/lib/validate/chat-image";

/** PRE-08 *Prepared in the browser*: the long edge is at most 1,600 px. */
export const CHAT_IMAGE_MAX_EDGE = 1600;
/** PRE-08 *In the chat list*: the image is shown within 240 x 240 px. */
export const CHAT_THUMB_MAX = 240;

/** Aspect kept, never upscaled, each side at least 1: the long edge is at most `max`. */
export function fitLongEdge(w: number, h: number, max: number): { width: number; height: number } {
  const long = Math.max(w, h);
  if (long <= max) return { width: w, height: h };
  const k = max / long;
  return {
    width: Math.max(1, Math.round(w * k)),
    height: Math.max(1, Math.round(h * k)),
  };
}

/** The draw size: the long edge at most 1,600 px, aspect kept, never upscaled, each side at least 1. */
export const fitSize = (w: number, h: number) => fitLongEdge(w, h, CHAT_IMAGE_MAX_EDGE);

/** The list box: at most 240 x 240 px, aspect kept, never upscaled, each side at least 1. */
export const thumbSize = (w: number, h: number) => fitLongEdge(w, h, CHAT_THUMB_MAX);

/**
 * The list box as CSS: the capped width in px plus the aspect ratio of the capped size, so a box clamped by its
 * container (`max-width: 100%`) keeps its shape and its height follows the width.
 */
export function thumbBox(w: number, h: number): { width: number; aspectRatio: string } {
  const t = thumbSize(w, h);
  return { width: t.width, aspectRatio: `${t.width} / ${t.height}` };
}

export type ChatFit =
  | { ok: true; bytes: Uint8Array; mime: "image/png" | "image/jpeg" }
  | { ok: false; code: "image_too_large" | "image_invalid" };

/** PNG once, then the JPEG quality ladder (at most 1 + 7 encodes); the first result within maxBytes wins. */
export async function fitChatImage(
  encode: (type: "png" | "jpeg", quality?: number) => Promise<Uint8Array | null>,
  maxBytes: number = CHAT_IMAGE_LIMITS.maxBytes,
): Promise<ChatFit> {
  const png = await encode("png");
  if (!png) return { ok: false, code: "image_invalid" };
  if (png.length <= maxBytes) return { ok: true, bytes: png, mime: "image/png" };
  for (const q of JPEG_QUALITIES) {
    const jpeg = await encode("jpeg", q);
    if (!jpeg) return { ok: false, code: "image_invalid" };
    if (jpeg.length <= maxBytes) return { ok: true, bytes: jpeg, mime: "image/jpeg" };
  }
  return { ok: false, code: "image_too_large" };
}
