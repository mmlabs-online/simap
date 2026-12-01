import { CHAT_LIMITS } from "@/lib/chat/rate";
import { isMessageId } from "./chat-query";

export type ChatPostParse = { ok: true; raw: string } | { ok: false };
export type ChatBodyResult =
  | { ok: true; value: string }
  | { ok: false; reason: "empty" | "too_long" | "invalid_char" };

/** Shape of POST /api/rooms/[id]/chat: a plain object with exactly the key `body` (a string). */
export function parseChatPost(json: unknown): ChatPostParse {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return { ok: false };
  const keys = Object.keys(json);
  if (keys.length !== 1 || keys[0] !== "body") return { ok: false };
  const body = (json as { body: unknown }).body;
  return typeof body === "string" ? { ok: true, raw: body } : { ok: false };
}

/** Shape of POST /api/rooms/[id]/chat/read: a plain object with exactly the key `lastReadId` (a message id). */
export function parseMarkRead(json: unknown): { ok: true; lastReadId: string } | { ok: false } {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return { ok: false };
  const keys = Object.keys(json);
  if (keys.length !== 1 || keys[0] !== "lastReadId") return { ok: false };
  const v = (json as { lastReadId: unknown }).lastReadId;
  return typeof v === "string" && isMessageId(v) ? { ok: true, lastReadId: v } : { ok: false };
}

// Control characters other than "\n", lone surrogates, line/paragraph separators, and format characters other than
// ZWJ (U+200D) and the emoji tag characters (U+E0020-U+E007F). VS16 (Mn) and keycap (Me) need no exception.
const REFUSED = /(?!\n)\p{Cc}|\p{Cs}|\p{Zl}|\p{Zp}|(?![‍\u{E0020}-\u{E007F}])\p{Cf}/u;

/** The text PRE-08 counts and stores: CRLF/CR as LF, NFC, trimmed. No validation. */
export function prepareChatBody(v: string): string {
  return v.replace(/\r\n?/g, "\n").normalize("NFC").trim();
}

/** PRE-08: NFC, trimmed, 1-500 code points, newlines kept, emoji allowed, other control characters refused. */
export function normalizeChatBody(v: string): ChatBodyResult {
  const s = prepareChatBody(v);
  if (REFUSED.test(s)) return { ok: false, reason: "invalid_char" };
  const n = [...s].length;
  if (n === 0) return { ok: false, reason: "empty" };
  if (n > CHAT_LIMITS.maxBodyCodePoints) return { ok: false, reason: "too_long" };
  return { ok: true, value: s };
}
