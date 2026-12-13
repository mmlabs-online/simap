import { validateStaticImage, type StaticImageResult } from "./static-image";
import { isCanonicalUuid } from "./uuid";

/** PRE-08 *Images* / D192: static PNG or JPEG, at most 1 MB and 2,048 px per side. */
export const CHAT_IMAGE_LIMITS = { maxBytes: 1_048_576, maxPx: 2048 } as const;
export const CHAT_IMAGE_TYPES = ["image/png", "image/jpeg"] as const;
export type ChatImageMime = (typeof CHAT_IMAGE_TYPES)[number];

export type ChatImageResult = StaticImageResult;

/** Chat image checks: the shared static-image validator with the chat limits (D192). */
export function validateChatImage(bytes: Uint8Array, declared: ChatImageMime): ChatImageResult {
  return validateStaticImage(bytes, declared, CHAT_IMAGE_LIMITS);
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
