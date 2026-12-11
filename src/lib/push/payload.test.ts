import { describe, expect, it } from "vitest";
import { buildMentionPayload, excerpt, messageExcerpt } from "./payload";

const cp = (s: string) => [...s].length;

describe("excerpt", () => {
  it("keeps up to 80 code points, cuts longer ones to at most 80 ending in an ellipsis", () => {
    expect(excerpt("a".repeat(80))).toBe("a".repeat(80));
    const cut = excerpt("a".repeat(81));
    expect(cut).toBe(`${"a".repeat(79)}…`);
    expect(cp(cut)).toBe(80);
  });
  it("does not split ZWJ or VS16 sequences", () => {
    const family = "👨‍👩‍👧‍👦"; // 7 code points
    const s = `${"a".repeat(76)}${family}${"b".repeat(5)}`;
    const cut = excerpt(s);
    expect(cut).toBe(`${"a".repeat(76)}…`);
    const heart = "❤️"; // heart + VS16
    const t = excerpt(`${"a".repeat(78)}${heart}${"b".repeat(5)}`);
    expect(t).toBe(`${"a".repeat(78)}…`);
    expect(cp(t)).toBeLessThanOrEqual(80);
  });
  it("keeps Vietnamese diacritics intact", () => {
    expect(excerpt("Nguyễn Thị Ánh")).toBe("Nguyễn Thị Ánh");
    expect(excerpt(`${"ế".repeat(100)}`)).toBe(`${"ế".repeat(79)}…`);
  });
  it("collapses newlines and tabs", () => {
    expect(excerpt("  a\n\nb\t\tc  ")).toBe("a b c");
  });
});

describe("buildMentionPayload", () => {
  const input = {
    orgId: "o",
    roomId: "r",
    roomName: "R".repeat(100),
    messageId: "42",
    senderName: "S".repeat(100),
    body: "x".repeat(500),
  };
  it("has exactly the agreed keys and stays small", () => {
    const p = buildMentionPayload(input);
    expect(Object.keys(p)).toEqual([
      "v",
      "type",
      "org",
      "roomId",
      "roomName",
      "messageId",
      "sender",
      "body",
    ]);
    expect(JSON.stringify(p).length).toBeLessThan(1024);
    expect(p).toMatchObject({ v: 1, type: "chat_mention", org: "o", sender: input.senderName });
  });
});

describe("messageExcerpt", () => {
  it("is [Image] for an image message and excerpt() otherwise", () => {
    expect(messageExcerpt("", true)).toBe("[Image]");
    expect(messageExcerpt("a  b")).toBe("a b");
    expect(messageExcerpt("a  b", false)).toBe("a b");
  });
  it("buildMentionPayload uses [Image] with hasImage", () => {
    const base = { orgId: "o", roomId: "r", roomName: "R", messageId: "1", senderName: "S" };
    expect(buildMentionPayload({ ...base, body: "", hasImage: true }).body).toBe("[Image]");
    expect(buildMentionPayload({ ...base, body: "hi" }).body).toBe("hi");
  });
});
