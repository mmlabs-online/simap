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
