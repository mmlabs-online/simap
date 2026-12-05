import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { describe, expect, it } from "vitest";
import { checkChatMentions, prepareChatBody } from "@/lib/validate/chat";
import {
  activeMentionQuery,
  applyPick,
  buildMentionPost,
  canAddPick,
  mentionSegments,
  mentionsMember,
  picksAfterSend,
  type MentionPick,
} from "./mentions";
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
    author: {
      memberId: ID2,
      displayName: "B",
      character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
      hasPhoto: false,
      photoVersion: 0,
    },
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

const pick = (memberId: string, name: string, at = 0): MentionPick => ({
  memberId,
  text: `@${name}`,
  at,
});
const IDS = [1, 2, 3, 4, 5, 6, 7].map(
  (n) => `${n}`.repeat(8) + "-1111-4111-8111-" + `${n}`.repeat(12),
);

describe("activeMentionQuery", () => {
  const q = (t: string, caret = t.length, composing = false) =>
    activeMentionQuery(t, caret, caret, composing);
  it("@ at start, after a space and after a newline gives the query", () => {
    expect(q("@")).toEqual({ start: 0, end: 1, query: "" });
    expect(q("hi @ng")).toEqual({ start: 3, end: 6, query: "ng" });
    expect(q("hi\n@Đỗ")).toEqual({ start: 3, end: 6, query: "Đỗ" });
  });
  it("end runs to the end of the token when the caret is inside it", () => {
    expect(q("@Anna x", 3)).toEqual({ start: 0, end: 5, query: "An" });
  });
  it("is null for a@b, whitespace after @, @@x, a caret before @, composing, long query, selection", () => {
    expect(q("a@b")).toBeNull();
    expect(q("@a b")).toBeNull();
    expect(q("@@x")).toBeNull();
    expect(q("hi @x", 2)).toBeNull();
    expect(q("@x", 2, true)).toBeNull();
    expect(q("@" + "a".repeat(51))).toBeNull();
    expect(q("@" + "a".repeat(50))).not.toBeNull();
    expect(activeMentionQuery("@abc", 1, 3, false)).toBeNull();
  });
});

describe("applyPick", () => {
  it("replaces the token with @Name and a space, caret after the space", () => {
    const t = "hi @ng";
    const r = applyPick(t, activeMentionQuery(t, 6, 6, false)!, "Nguyễn An");
    expect(r.text).toBe("hi @Nguyễn An ");
    expect(r.caret).toBe(r.text.length);
    expect(r.pick).toEqual({ text: "@Nguyễn An", at: 3 });
  });
  it("adds no second space when whitespace follows, and works mid-text", () => {
    const t = "a @x b";
    const r = applyPick(t, activeMentionQuery(t, 4, 4, false)!, "An");
    expect(r.text).toBe("a @An b");
    expect(r.caret).toBe(6);
  });
});

describe("buildMentionPost", () => {
  const post = (draft: string, picks: MentionPick[]) => buildMentionPost(draft, picks);
  it("counts code points: an emoji (and a ZWJ sequence) before the mention", () => {
    const r = post("\u{1F600} @An hi", [pick(IDS[0]!, "An")]);
    expect(r.mentions).toEqual([{ memberId: IDS[0], start: 2, end: 5 }]);
    const z = post("\u{1F468}\u200D\u{1F469} @An", [pick(IDS[0]!, "An")]);
    expect(z.mentions[0]).toEqual({ memberId: IDS[0], start: 4, end: 7 });
  });
  it("matches an NFD draft against an NFC name and trims the text", () => {
    const draft = "  @Nguy\u1EC5n".normalize("NFD") + " ok  ";
    const r = post(draft, [pick(IDS[0]!, "Nguyễn")]);
    expect(r.mentions).toEqual([{ memberId: IDS[0], start: 0, end: 7 }]);
  });
  it("handles CRLF", () => {
    const r = post("a\r\n@An", [pick(IDS[0]!, "An")]);
    expect(r.mentions[0]).toEqual({ memberId: IDS[0], start: 2, end: 5 });
  });
  it("ranges pass checkChatMentions on the prepared body", () => {
    const draft = " \u{1F600} @An, and @Bình\n";
    const r = post(draft, [pick(IDS[0]!, "An"), pick(IDS[1]!, "Bình")]);
    expect(r.mentions).toHaveLength(2);
    expect(checkChatMentions(prepareChatBody(draft), r.mentions).ok).toBe(true);
  });
  it("drops an edited name and a deleted mention", () => {
    expect(post("@Anx hi", [pick(IDS[0]!, "An")]).mentions).toEqual([]);
    expect(post("hi", [pick(IDS[0]!, "An")]).mentions).toEqual([]);
  });
  it("@Ann does not claim @Annabel, x@Ann is not claimed, @Ann, is kept", () => {
    expect(post("@Annabel", [pick(IDS[0]!, "Ann")]).mentions).toEqual([]);
    expect(post("x@Ann", [pick(IDS[0]!, "Ann")]).mentions).toEqual([]);
    expect(post("@Ann, hi", [pick(IDS[0]!, "Ann")]).mentions).toEqual([
      { memberId: IDS[0], start: 0, end: 4 },
    ]);
  });
  it("longest first: @Ann Le and @Ann picks do not overlap", () => {
    const r = post("@Ann Le and @Ann", [pick(IDS[0]!, "Ann"), pick(IDS[1]!, "Ann Le")]);
    expect(r.mentions).toEqual([
      { memberId: IDS[1], start: 0, end: 7 },
      { memberId: IDS[0], start: 12, end: 16 },
    ]);
  });
  it("the same member twice claims two occurrences; an extra pick is dropped", () => {
    const two = post("@An @An", [pick(IDS[0]!, "An", 0), pick(IDS[0]!, "An", 4)]);
    expect(two.mentions).toHaveLength(2);
    const extra = post("@An", [pick(IDS[0]!, "An", 0), pick(IDS[0]!, "An", 4)]);
    expect(extra.mentions).toHaveLength(1);
    expect(extra.kept).toHaveLength(1);
  });
  it("two members with the same name keep pick order", () => {
    const r = post("@An @An", [pick(IDS[1]!, "An", 4), pick(IDS[0]!, "An", 0)]);
    expect(r.mentions.map((m) => m.memberId)).toEqual([IDS[0], IDS[1]]);
  });
  it("caps at 20 ranges", () => {
    const picks = Array.from({ length: 25 }, (_, i) => pick(IDS[0]!, "A", i));
    const r = post(Array(25).fill("@A").join(" "), picks);
    expect(r.mentions).toHaveLength(20);
    expect(r.kept).toHaveLength(20);
  });
});

describe("canAddPick and picksAfterSend", () => {
  const five = IDS.slice(0, 5).map((id, i) => pick(id, `N${i}`, i));
  const draft = five.map((p) => p.text).join(" ");
  it("refuses a 6th distinct member, allows re-picking, frees a slot when edited away", () => {
    expect(canAddPick(draft, five, IDS[5]!)).toBe(false);
    expect(canAddPick(draft, five, IDS[2]!)).toBe(true);
    expect(canAddPick(draft.replace("@N4", "N4"), five, IDS[5]!)).toBe(true);
  });
  it("keeps picks on failure and clears them only when the draft was cleared", () => {
    expect(picksAfterSend({ ok: false, draftCleared: false, picks: five })).toEqual(five);
    expect(picksAfterSend({ ok: true, draftCleared: false, picks: five })).toEqual(five);
    expect(picksAfterSend({ ok: true, draftCleared: true, picks: five })).toEqual([]);
  });
});
