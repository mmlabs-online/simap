import { normalizeChatBody, prepareChatBody } from "@/lib/validate/chat";
import { CHAT_LIMITS } from "./rate";

export type KeyInfo = {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  isComposing: boolean;
  keyCode: number;
  /** True from `compositionstart` until just after `compositionend` (Safari fires keydown after it). */
  composing: boolean;
};

/** What a keydown in the composer does: plain Enter sends, Shift+Enter is a newline, the rest is the browser's. */
export function composerKeyAction(e: KeyInfo): "send" | "newline" | "none" {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229 || e.composing) return "none";
  if (e.altKey || e.ctrlKey || e.metaKey) return "none";
  return e.shiftKey ? "newline" : "send";
}

/** Code points of the draft after the server's normalisation (NFC, LF, trimmed). */
export function chatBodyCount(draft: string): number {
  return [...prepareChatBody(draft)].length;
}

export type ComposerCheck = {
  count: number;
  showCount: boolean;
  over: boolean;
  canSend: boolean;
  hint: "invalid_message" | null;
};

const COUNT_FROM = CHAT_LIMITS.maxBodyCodePoints - 100;

export function composerCheck(draft: string): ComposerCheck {
  const count = chatBodyCount(draft);
  const r = normalizeChatBody(draft);
  return {
    count,
    showCount: count >= COUNT_FROM,
    over: count > CHAT_LIMITS.maxBodyCodePoints,
    canSend: r.ok,
    hint: !r.ok && r.reason === "invalid_char" ? "invalid_message" : null,
  };
}

export type ImageState = "none" | "preparing" | "ready";

/** Whether Send is allowed: a ready image sends alone or with valid text; a preparing image blocks sending. */
export function composerSendable(check: ComposerCheck, image: ImageState): boolean {
  if (image === "preparing") return false;
  if (image === "ready") return check.canSend || check.count === 0;
  return check.canSend;
}

const RETRY_DEFAULT_S = 5;
const RETRY_MAX_S = 60;

/** `Retry-After` in whole seconds, clamped to 1..60; a missing or odd value gives 5. */
export function parseRetryAfter(h: string | null): number {
  if (h === null || !/^\d+$/.test(h)) return RETRY_DEFAULT_S;
  return Math.min(RETRY_MAX_S, Math.max(1, Number(h)));
}

/** Whole seconds left of a lock, rounded up; 0 once `lockedUntil` is reached. */
export function retryLeftS(lockedUntil: number, now: number): number {
  return Math.max(0, Math.ceil((lockedUntil - now) / 1000));
}

export type ComposerMode = "hidden" | "compose" | "needsCheckin" | "readOnly" | "muted";

export function composerMode({
  status,
  canPost,
  access,
  muted = false,
}: {
  status: "loading" | "ready" | "error";
  canPost: boolean;
  access: "member" | "super_admin" | null;
  /** A voted mute (PRE-08); before "needsCheckin", as checking in would not help. */
  muted?: boolean;
}): ComposerMode {
  if (status !== "ready" || access === null) return "hidden";
  if (access === "super_admin") return "readOnly";
  if (muted) return "muted";
  return canPost ? "compose" : "needsCheckin";
}
