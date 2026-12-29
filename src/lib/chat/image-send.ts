import { CHAT_LIMITS } from "./rate";

/** Wait after an image post before the text: the 1 message per second limit plus a margin. */
export const TEXT_AFTER_IMAGE_MS = CHAT_LIMITS.perSecond * 1000 + 100;
const RETRY_MAX_S = 2;

export type StepResult = { ok: true } | { ok: false; code: string; retryAfterS?: number };

export type SendOutcome = {
  imagePosted: boolean;
  text: "none" | "sent" | "failed";
  error: { stage: "image" | "text"; code: string; retryAfterS?: number } | null;
};

/**
 * Image first, then the field text as its own message (PRE-08). A refused image sends no text. The text waits for the
 * 1 message per second limit and gets one retry on a short 429 `too_many_messages`. Every attempt takes its own
 * security-check token first (D270); check refusals are never retried.
 */
export async function sendComposed({
  hasImage,
  hasText,
  takeToken,
  postImage,
  postText,
  sleep,
  cancelled,
  onImagePosted,
}: {
  hasImage: boolean;
  hasText: boolean;
  takeToken: () => Promise<string | null>;
  postImage: (token: string | null) => Promise<StepResult>;
  postText: (token: string | null) => Promise<StepResult>;
  sleep: (ms: number) => Promise<void>;
  cancelled: () => boolean;
  onImagePosted: () => void;
}): Promise<SendOutcome> {
  let imagePosted = false;
  if (hasImage) {
    const token = await takeToken();
    if (cancelled()) return { imagePosted, text: "none", error: null };
    const r = await postImage(token);
    if (!r.ok) {
      return { imagePosted: false, text: "none", error: { stage: "image", ...fields(r) } };
    }
    imagePosted = true;
    onImagePosted();
  }
  if (!hasText || cancelled()) return { imagePosted, text: "none", error: null };
  if (imagePosted) {
    await sleep(TEXT_AFTER_IMAGE_MS);
    if (cancelled()) return { imagePosted, text: "none", error: null };
  }
  let token = await takeToken();
  if (cancelled()) return { imagePosted, text: "none", error: null };
  let r = await postText(token);
  if (!r.ok && r.code === "too_many_messages" && (r.retryAfterS ?? 99) <= RETRY_MAX_S) {
    await sleep((r.retryAfterS ?? 1) * 1000 + 100);
    if (cancelled()) return { imagePosted, text: "none", error: null };
    token = await takeToken();
    if (cancelled()) return { imagePosted, text: "none", error: null };
    r = await postText(token);
  }
  if (r.ok) return { imagePosted, text: "sent", error: null };
  return { imagePosted, text: "failed", error: { stage: "text", ...fields(r) } };
}

function fields(r: { code: string; retryAfterS?: number }) {
  return r.retryAfterS === undefined
    ? { code: r.code }
    : { code: r.code, retryAfterS: r.retryAfterS };
}
