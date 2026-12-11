import { parseJpeg, stripPhotoMetadata, type PhotoType } from "./photo";
import { parsePng } from "./png";
import { isCanonicalUuid } from "./uuid";

/** PRE-08 *Images* / D192: static PNG or JPEG, at most 1 MB and 2,048 px per side. */
export const CHAT_IMAGE_LIMITS = { maxBytes: 1_048_576, maxPx: 2048 } as const;
export const CHAT_IMAGE_TYPES = ["image/png", "image/jpeg"] as const;
export type ChatImageMime = (typeof CHAT_IMAGE_TYPES)[number];

export type ChatImageResult =
  | { ok: true; mime: ChatImageMime; width: number; height: number; bytes: Uint8Array }
  | { ok: false; code: "image_invalid" | "image_too_large" };

const invalid = { ok: false, code: "image_invalid" } as const;
const tooLarge = { ok: false, code: "image_too_large" } as const;

type Parsed = { ok: true; width: number; height: number } | { ok: false };

const parseAs = (bytes: Uint8Array, type: PhotoType): Parsed => {
  if (type === "png") {
    const p = parsePng(bytes);
    return p.ok ? p : { ok: false };
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { ok: false };
  return parseJpeg(bytes);
};

/**
 * Server checks for a chat image, all before any DB write: the size cap first, then the structure of the declared
 * type (so a header that does not match the type fails its parser), static only (APNG refused by `parsePng`), each
 * side 1 to 2,048 px, then the photo parsers' metadata strip. The stripped bytes are parsed again and must keep the
 * dimensions (fail closed). No pixels are decoded.
 */
export function validateChatImage(bytes: Uint8Array, declared: ChatImageMime): ChatImageResult {
  if (bytes.length > CHAT_IMAGE_LIMITS.maxBytes) return tooLarge;
  const type: PhotoType = declared === "image/png" ? "png" : "jpeg";
  const p = parseAs(bytes, type);
  if (!p.ok || p.width < 1 || p.height < 1) return invalid;
  if (p.width > CHAT_IMAGE_LIMITS.maxPx || p.height > CHAT_IMAGE_LIMITS.maxPx) return tooLarge;
  const stripped = stripPhotoMetadata(bytes, type);
  const again = parseAs(stripped, type);
  if (!again.ok || again.width !== p.width || again.height !== p.height) return invalid;
  return { ok: true, mime: declared, width: p.width, height: p.height, bytes: stripped };
}

/** `?requestId=<uuid>`: exactly one key, a canonical UUID. */
export function parseChatImageQuery(
  params: URLSearchParams,
): { ok: true; requestId: string } | { ok: false } {
  const entries = [...params.entries()];
  if (entries.length !== 1) return { ok: false };
  const [key, value] = entries[0]!;
  if (key !== "requestId" || !isCanonicalUuid(value)) return { ok: false };
  return { ok: true, requestId: value };
}
