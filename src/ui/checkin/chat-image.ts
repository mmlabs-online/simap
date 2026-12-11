import { fitChatImage, fitSize } from "@/lib/chat/image-fit";
import { PHOTO_INPUT_LIMITS } from "@/lib/photo-crop";
import { validateChatImage, type ChatImageMime } from "@/lib/validate/chat-image";
import { apiErrorMessage } from "../copy/api";
import { chatCopy } from "../copy/chat";
import { chatCanvasConverter, type ChatImageConverter } from "./chat-image-canvas";

export type PreparedChatImage =
  | { ok: true; bytes: Uint8Array; mime: ChatImageMime; width: number; height: number }
  | { ok: false; code: "image_invalid" | "image_too_large" };

const invalid = { ok: false, code: "image_invalid" } as const;
const tooLarge = { ok: false, code: "image_too_large" } as const;

/**
 * Turns a pasted or dropped file into a chat image: decode (EXIF orientation applied), redraw with the long edge at
 * most 1,600 px, re-encode as PNG or JPEG within 1 MB, then re-check with the server's validator. Only encoder
 * output is returned, never the input bytes. Never throws.
 */
export async function prepareChatImage(
  file: Blob,
  converter: ChatImageConverter = chatCanvasConverter,
): Promise<PreparedChatImage> {
  if (file.size > PHOTO_INPUT_LIMITS.maxBytes) return tooLarge;
  try {
    const source = await converter.decode(file);
    if (!source) return invalid;
    let fit: Awaited<ReturnType<typeof fitChatImage>>;
    try {
      const { width, height } = source;
      if (!(width > 0 && height > 0)) return invalid;
      if (width * height > PHOTO_INPUT_LIMITS.maxPixels) return tooLarge;
      const size = fitSize(width, height);
      const rendered = await source.render(size.width, size.height);
      if (!rendered) return invalid;
      fit = await fitChatImage(rendered.encode);
    } finally {
      source.close();
    }
    if (!fit.ok) return { ok: false, code: fit.code };
    const check = validateChatImage(fit.bytes, fit.mime);
    if (!check.ok) return { ok: false, code: check.code };
    return {
      ok: true,
      bytes: check.bytes,
      mime: check.mime,
      width: check.width,
      height: check.height,
    };
  } catch {
    return invalid;
  }
}

/** Chat copy for the two image codes whose shared text names the device image limit; the rest is the API copy. */
export function chatErrorMessage(code: string): string {
  return chatCopy.imageErrors[code] ?? apiErrorMessage(code);
}
