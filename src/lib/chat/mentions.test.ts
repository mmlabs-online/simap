import { describe, expect, it } from "vitest";
import { mentionSegments, mentionsMember } from "./mentions";
import type { ChatMessageDto } from "./types";

const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";
const mention = (memberId: string, start: number, end: number, displayName: string) => ({
  memberId,
  start,
  end,
  displayName,
});

describe("mentionSegments", () => {
  it("text/mention/text split by code points with emoji and newlines", () => {
    const body = "\u{1F600}\nhi @An ok";
    const s = mentionSegments(body, [mention(ID1, 5, 8, "An")]);
    expect(s).toEqual([
      { kind: "text", text: "\u{1F600}\nhi " },
      { kind: "mention", memberId: ID1, displayName: "An" },
      { kind: "text", text: " ok" },
    ]);
  });

  it("replaces the range with the current name even when its length differs", () => {
    const s = mentionSegments("@An hi", [mention(ID1, 0, 3, "Nguyễn Văn An")]);
    expect(s[0]).toEqual({ kind: "mention", memberId: ID1, displayName: "Nguyễn Văn An" });
    expect(s[1]).toEqual({ kind: "text", text: " hi" });
  });

  it("invalid or overlapping ranges fall back to plain text, never throw", () => {
    expect(mentionSegments("@An hi", [mention(ID1, 0, 99, "An")])).toEqual([
      { kind: "text", text: "@An hi" },
    ]);
    const s = mentionSegments("@An@Bo", [mention(ID1, 0, 3, "An"), mention(ID2, 2, 6, "Bo")]);
    expect(s).toEqual([
      { kind: "mention", memberId: ID1, displayName: "An" },
      { kind: "text", text: "@Bo" },
    ]);
    expect(mentionSegments("abc", [mention(ID1, 1.5, 2, "x"), mention(ID1, 2, 2, "x")])).toEqual([
      { kind: "text", text: "abc" },
    ]);
  });

  it("no mentions / undefined gives one text segment", () => {
    expect(mentionSegments("hi", undefined)).toEqual([{ kind: "text", text: "hi" }]);
    expect(mentionSegments("hi", [])).toEqual([{ kind: "text", text: "hi" }]);
  });
});

describe("mentionsMember", () => {
  const msg = (over: Partial<ChatMessageDto>): ChatMessageDto => ({
    id: "1",
    author: { memberId: ID2, displayName: "B", pixelLook: null, hasPhoto: false, photoVersion: 0 },
    createdAt: "2026-12-02T00:00:00.000Z",
    body: "@An",
    deleted: false,
    mentions: [mention(ID1, 0, 3, "An")],
    ...over,
  });
  it("is true only for a listed id; false for a null viewer and for deleted messages", () => {
    expect(mentionsMember(msg({}), ID1)).toBe(true);
    expect(mentionsMember(msg({}), ID2)).toBe(false);
    expect(mentionsMember(msg({}), null)).toBe(false);
    expect(mentionsMember(msg({ deleted: true, body: null }), ID1)).toBe(false);
    expect(mentionsMember(msg({ mentions: undefined }), ID1)).toBe(false);
  });
});
