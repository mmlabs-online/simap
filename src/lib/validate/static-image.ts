import { parseJpeg, stripPhotoMetadata, type PhotoType } from "./photo";
import { parsePng } from "./png";

export type StaticImageMime = "image/png" | "image/jpeg";
export type StaticImageLimits = { readonly maxBytes: number; readonly maxPx: number };

export type StaticImageResult =
  | { ok: true; mime: StaticImageMime; width: number; height: number; bytes: Uint8Array }
  | { ok: false; code: "image_invalid" | "image_too_large" };

const invalid = { ok: false, code: "image_invalid" } as const;
const tooLarge = { ok: false, code: "image_too_large" } as const;

type Parsed = { ok: true; width: number; height: number } | { ok: false };

export const parseAs = (bytes: Uint8Array, type: PhotoType): Parsed => {
  if (type === "png") {
    const p = parsePng(bytes);
    return p.ok ? p : { ok: false };
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { ok: false };
  return parseJpeg(bytes);
};

/**
 * Server checks for a static PNG or JPEG, all before any DB write: the size cap first, then the structure of the
 * declared type (so a header that does not match the type fails its parser), static only (APNG refused by `parsePng`),
 * each side 1 to `maxPx` px, then the photo parsers' metadata strip. The stripped bytes are parsed again and must keep
 * the dimensions (fail closed). No pixels are decoded.
 */
export function validateStaticImage(
  bytes: Uint8Array,
  declared: StaticImageMime,
  limits: StaticImageLimits,
): StaticImageResult {
  if (bytes.length > limits.maxBytes) return tooLarge;
  const type: PhotoType = declared === "image/png" ? "png" : "jpeg";
  const p = parseAs(bytes, type);
  if (!p.ok || p.width < 1 || p.height < 1) return invalid;
  if (p.width > limits.maxPx || p.height > limits.maxPx) return tooLarge;
  const stripped = stripPhotoMetadata(bytes, type);
  const again = parseAs(stripped, type);
  if (!again.ok || again.width !== p.width || again.height !== p.height) return invalid;
  return { ok: true, mime: declared, width: p.width, height: p.height, bytes: stripped };
}
