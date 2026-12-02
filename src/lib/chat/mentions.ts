import { prepareChatBody } from "@/lib/validate/chat";
import type { ChatMessageDto } from "./types";

/** PRE-08 / D106: at most 5 distinct mentioned members per message; 20 ranges bound the payload. */
export const MENTION_LIMITS = { maxDistinct: 5, maxRanges: 20 } as const;

/** A mention as posted: the code-point range `[start, end)` of the normalised body that holds the typed `@Name`. */
export type MentionRange = { memberId: string; start: number; end: number };

/** A stored mention as the API sends it, with the member's current display name. */
export type ChatMention = MentionRange & { displayName: string };

export type MentionSegment =
  | { kind: "text"; text: string }
  | { kind: "mention"; memberId: string; displayName: string };

/**
 * Splits a body into text and mention segments by code points. A range that is out of bounds or overlaps the
 * previous one is left as plain text; never throws.
 */
export function mentionSegments(
  body: string,
  mentions: readonly ChatMention[] | undefined,
): MentionSegment[] {
  const cps = [...body];
  const out: MentionSegment[] = [];
  let pos = 0;
  const sorted = [...(mentions ?? [])].sort((a, b) => a.start - b.start);
  for (const m of sorted) {
    if (!Number.isInteger(m.start) || !Number.isInteger(m.end)) continue;
    if (m.start < pos || m.end <= m.start || m.end > cps.length) continue;
    if (m.start > pos) out.push({ kind: "text", text: cps.slice(pos, m.start).join("") });
    out.push({ kind: "mention", memberId: m.memberId, displayName: m.displayName });
    pos = m.end;
  }
  if (pos < cps.length || out.length === 0)
    out.push({ kind: "text", text: cps.slice(pos).join("") });
  return out;
}

/** True when the message (not unsent) mentions the member. */
export function mentionsMember(m: ChatMessageDto, memberId: string | null): boolean {
  return memberId !== null && !m.deleted && (m.mentions ?? []).some((x) => x.memberId === memberId);
}

/** SIM-101.2: the suggestion list shows at most 8 members; `q` is at most 50 code points. */
export const MENTIONABLE_LIMITS = { maxQuery: 50, maxResults: 8 } as const;

/**
 * A member picked from the suggestion list. `text` is `"@" + NFC display name`; `at` is the UTF-16 index of the
 * inserted "@" at pick time, used only to order picks of the same text (never as an offset).
 */
export type MentionPick = { memberId: string; text: string; at: number };

export type MentionQuery = { start: number; end: number; query: string };

const WS = /\s/u;

/**
 * The `@query` token at the caret, in UTF-16 indexes of `text` (textarea coordinates), or null. The "@" must be at
 * the start or after whitespace; no whitespace between it and the caret; no selection; no IME composition.
 * `end` is the end of the token (next whitespace or the end of the text).
 */
export function activeMentionQuery(
  text: string,
  selStart: number,
  selEnd: number,
  composing: boolean,
): MentionQuery | null {
  if (composing || selStart !== selEnd || selStart < 0 || selStart > text.length) return null;
  let i = selStart;
  while (i > 0 && text[i - 1] !== "@" && !WS.test(text[i - 1]!)) i--;
  if (i === 0 || text[i - 1] !== "@") return null;
  const start = i - 1;
  if (start > 0 && !WS.test(text[start - 1]!)) return null;
  const query = text.slice(start + 1, selStart);
  if ([...query].length > MENTIONABLE_LIMITS.maxQuery) return null;
  let end = selStart;
  while (end < text.length && !WS.test(text[end]!)) end++;
  return { start, end, query };
}

/** Replaces the token with `@Name ` (no second space when whitespace follows). The caret goes after the space. */
export function applyPick(
  text: string,
  q: MentionQuery,
  name: string,
): { text: string; caret: number; pick: Pick<MentionPick, "text" | "at"> } {
  const label = `@${name.normalize("NFC").trim()}`;
  const next = text[q.end];
  const hasSpace = next !== undefined && WS.test(next);
  const inserted = hasSpace ? label : `${label} `;
  return {
    text: text.slice(0, q.start) + inserted + text.slice(q.end),
    caret: q.start + label.length + (next === " " || !hasSpace ? 1 : 0),
    pick: { text: label, at: q.start },
  };
}

const AFTER_NAME = /[\p{L}\p{N}\p{M}]/u;

/** Start indexes of `needle` in `body` that follow whitespace (or the start) and are not followed by a letter. */
function occurrences(body: string, needle: string): number[] {
  const out: number[] = [];
  for (let i = body.indexOf(needle); i !== -1; i = body.indexOf(needle, i + 1)) {
    const before = i === 0 || WS.test(body[i - 1]!);
    const after = body.slice(i + needle.length, i + needle.length + 2);
    const first = after === "" ? "" : String.fromCodePoint(after.codePointAt(0)!);
    if (before && (first === "" || !AFTER_NAME.test(first))) out.push(i);
  }
  return out;
}

/**
 * The mention ranges to post for a draft. Picks are matched against the prepared body at send time (offsets are
 * never stored at pick time): longest text first, then left to right; an edited, deleted or unmatched pick is
 * dropped silently. Ranges are code points of `prepareChatBody(draft)`, at most 20.
 */
export function buildMentionPost(
  draft: string,
  picks: readonly MentionPick[],
): { mentions: MentionRange[]; kept: MentionPick[] } {
  const body = prepareChatBody(draft);
  const taken: [number, number][] = [];
  const found: { pick: MentionPick; i: number; len: number }[] = [];
  const texts = [...new Set(picks.map((p) => p.text))].sort((a, b) => b.length - a.length);
  for (const text of texts) {
    const mine = picks.filter((p) => p.text === text).sort((a, b) => a.at - b.at);
    const free = occurrences(body, text).filter(
      (i) => !taken.some(([s, e]) => i < e && i + text.length > s),
    );
    // Same-text occurrences cannot overlap each other unless the text repeats itself; skip any that do.
    let last = -1;
    const slots: number[] = [];
    for (const i of free) {
      if (i >= last) {
        slots.push(i);
        last = i + text.length;
      }
    }
    mine.slice(0, slots.length).forEach((pick, k) => {
      found.push({ pick, i: slots[k]!, len: text.length });
      taken.push([slots[k]!, slots[k]! + text.length]);
    });
  }
  found.sort((a, b) => a.i - b.i);
  const kept = found.slice(0, MENTION_LIMITS.maxRanges);
  return {
    mentions: kept.map(({ pick, i, len }) => {
      const start = [...body.slice(0, i)].length;
      return { memberId: pick.memberId, start, end: start + [...body.slice(i, i + len)].length };
    }),
    kept: kept.map((k) => k.pick),
  };
}

/** Distinct members whose picks still resolve in the draft. */
export function resolvedDistinct(draft: string, picks: readonly MentionPick[]): number {
  return new Set(buildMentionPost(draft, picks).kept.map((p) => p.memberId)).size;
}

/** False when 5 distinct members already resolve and `memberId` is a sixth. Re-picking a member is allowed. */
export function canAddPick(
  draft: string,
  picks: readonly MentionPick[],
  memberId: string,
): boolean {
  const ids = new Set(buildMentionPost(draft, picks).kept.map((p) => p.memberId));
  return ids.has(memberId) || ids.size < MENTION_LIMITS.maxDistinct;
}

/** Picks are cleared only after a successful send of a draft that was cleared; otherwise kept. */
export function picksAfterSend({
  ok,
  draftCleared,
  picks,
}: {
  ok: boolean;
  draftCleared: boolean;
  picks: readonly MentionPick[];
}): MentionPick[] {
  return ok && draftCleared ? [] : [...picks];
}
