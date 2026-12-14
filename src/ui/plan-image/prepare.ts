import { planUploadSize } from "@/lib/plan-image/geometry";
import { fitChatImage } from "@/lib/chat/image-fit";
import { PHOTO_INPUT_LIMITS } from "@/lib/photo-crop";
import { PLAN_IMAGE_LIMITS, PLAN_IMAGE_TYPES, type PlanImageMime } from "@/lib/validate/plan-image";
import { validateStaticImage } from "@/lib/validate/static-image";
import { chatCanvasConverter, type ChatImageConverter } from "../checkin/chat-image-canvas";
import { apiErrorMessage } from "../copy/api";
import { planImageCopy } from "../copy/plan-image";

export type PreparedPlanImage =
  | { ok: true; bytes: Uint8Array<ArrayBuffer>; mime: PlanImageMime; width: number; height: number }
  | { ok: false; code: "image_invalid" | "image_too_large" };

const invalid = { ok: false, code: "image_invalid" } as const;
const tooLarge = { ok: false, code: "image_too_large" } as const;

/**
 * Turns a picked PNG or JPEG into a plan image upload: decode (EXIF orientation applied), redraw with the long edge at
 * most 2,048 px, re-encode as PNG (JPEG ladder when over 2 MB), then re-check with the server's validator. Only
 * encoder output is returned, never the input bytes. Never throws.
 */
export async function preparePlanImage(
  file: Blob,
  converter: ChatImageConverter = chatCanvasConverter,
): Promise<PreparedPlanImage> {
  if (!(PLAN_IMAGE_TYPES as readonly string[]).includes(file.type)) return invalid;
  if (file.size > PHOTO_INPUT_LIMITS.maxBytes) return tooLarge;
  try {
    const source = await converter.decode(file);
    if (!source) return invalid;
    let fit: Awaited<ReturnType<typeof fitChatImage>>;
    try {
      const { width, height } = source;
      if (!(width > 0 && height > 0)) return invalid;
      if (width * height > PHOTO_INPUT_LIMITS.maxPixels) return tooLarge;
      const size = planUploadSize(width, height);
      const rendered = await source.render(size.width, size.height);
      if (!rendered) return invalid;
      fit = await fitChatImage(rendered.encode, PLAN_IMAGE_LIMITS.maxBytes);
    } finally {
      source.close();
    }
    if (!fit.ok) return { ok: false, code: fit.code };
    const check = validateStaticImage(fit.bytes, fit.mime, PLAN_IMAGE_LIMITS);
    if (!check.ok) return { ok: false, code: check.code };
    return {
      ok: true,
      bytes: new Uint8Array(check.bytes),
      mime: check.mime,
      width: check.width,
      height: check.height,
    };
  } catch {
    return invalid;
  }
}

/** Plan copy for the two image codes whose shared text names the device image limit; the rest is the API copy. */
export function planImageErrorMessage(code: string): string {
  return planImageCopy.errors[code] ?? apiErrorMessage(code);
}
