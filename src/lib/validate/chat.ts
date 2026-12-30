import { MENTION_LIMITS, type MentionRange } from "@/lib/chat/mentions";
import { CHAT_LIMITS } from "@/lib/chat/rate";
import { isMessageId } from "./chat-query";
import { isCanonicalUuid } from "./uuid";

export type ChatPostParse = { ok: true; raw: string; mentions: MentionRange[] } | { ok: false };
export type ChatBodyResult =
  | { ok: true; value: string }
  | { ok: false; reason: "empty" | "too_long" | "invalid_char" };

const MENTION_KEYS = ["end", "memberId", "start"];

function parseMentionEntry(v: unknown): MentionRange | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  if (Object.keys(v).sort().join() !== MENTION_KEYS.join()) return null;
  const { memberId, start, end } = v as Record<string, unknown>;
  if (!isCanonicalUuid(memberId)) return null;
  if (typeof start !== "number" || !Number.isSafeInteger(start) || start < 0) return null;
  if (typeof end !== "number" || !Number.isSafeInteger(end) || end < 0) return null;
  return { memberId, start, end };
}

/**
 * Shape of POST /api/rooms/[id]/chat: a plain object with `body` (a string) and optionally `mentions`, at most 20
 * `{ memberId, start, end }` entries. Absent `mentions` gives `[]`. Semantics are checked by `checkChatMentions`.
 */
export function parseChatPost(json: unknown): ChatPostParse {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return { ok: false };
  const keys = Object.keys(json);
  if (keys.some((k) => k !== "body" && k !== "mentions")) return { ok: false };
  const { body, mentions } = json as { body?: unknown; mentions?: unknown };
  if (typeof body !== "string") return { ok: false };
  if (!keys.includes("mentions")) return { ok: true, raw: body, mentions: [] };
  if (!Array.isArray(mentions) || mentions.length > MENTION_LIMITS.maxRanges) return { ok: false };
  const out: MentionRange[] = [];
  for (const e of mentions) {
    const m = parseMentionEntry(e);
    if (m === null) return { ok: false };
    out.push(m);
  }
  return { ok: true, raw: body, mentions: out };
}

export type ChatMentionsResult =
  | { ok: true; value: MentionRange[] }
  | { ok: false; code: "too_many_mentions" | "invalid_mention" };

/**
 * PRE-08 / D106: more than 5 distinct members is `too_many_mentions` (checked first); a range outside the body, shorter
 * than 2 code points, overlapping another, or not starting at "@" is `invalid_mention`. `body` is the normalised
 * body; ranges are code points of it. Returns the ranges sorted by start.
 */
export function checkChatMentions(
  body: string,
  ranges: readonly MentionRange[],
): ChatMentionsResult {
  if (new Set(ranges.map((r) => r.memberId)).size > MENTION_LIMITS.maxDistinct) {
    return { ok: false, code: "too_many_mentions" };
  }
  const cps = [...body];
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  let prevEnd = 0;
  for (const r of sorted) {
    if (r.end > cps.length || r.end - r.start < 2) return { ok: false, code: "invalid_mention" };
    if (r.start < prevEnd || cps[r.start] !== "@") return { ok: false, code: "invalid_mention" };
    prevEnd = r.end;
  }
  return { ok: true, value: sorted };
}

/** Shape of POST /api/rooms/[id]/chat/read: a plain object with exactly the key `lastReadId` (a message id). */
export function parseMarkRead(json: unknown): { ok: true; lastReadId: string } | { ok: false } {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return { ok: false };
  const keys = Object.keys(json);
  if (keys.length !== 1 || keys[0] !== "lastReadId") return { ok: false };
  const v = (json as { lastReadId: unknown }).lastReadId;
  return typeof v === "string" && isMessageId(v) ? { ok: true, lastReadId: v } : { ok: false };
}

/** Shape of POST /api/rooms/[id]/chat/mute-votes: a plain object with exactly the key `messageId` (a message id). */
export function parseMuteVoteStart(json: unknown): { ok: true; messageId: string } | { ok: false } {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return { ok: false };
  const keys = Object.keys(json);
  if (keys.length !== 1 || keys[0] !== "messageId") return { ok: false };
  const v = (json as { messageId: unknown }).messageId;
  return typeof v === "string" && isMessageId(v) ? { ok: true, messageId: v } : { ok: false };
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
