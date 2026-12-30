import { describe, expect, it } from "vitest";
import {
  checkChatMentions,
  normalizeChatBody,
  parseChatPost,
  parseMarkRead,
  parseMuteVoteStart,
  prepareChatBody,
} from "./chat";

const ok = (v: string) => {
  const r = normalizeChatBody(v);
  if (!r.ok) throw new Error(`refused: ${r.reason}`);
  return r.value;
};
const reason = (v: string) => {
  const r = normalizeChatBody(v);
  return r.ok ? null : r.reason;
};

describe("normalizeChatBody", () => {
  it("keeps Vietnamese diacritics unchanged", () => {
    expect(ok("Chào cả nhà, ăn trưa không?")).toBe("Chào cả nhà, ăn trưa không?");
  });
  it("NFD input comes back NFC; 500 NFC code points whose NFD form is longer are accepted", () => {
    const nfd = "Tiếng Việt".normalize("NFD");
    expect(ok(nfd)).toBe("Tiếng Việt".normalize("NFC"));
    const long = "ế".repeat(500);
    expect(long.normalize("NFD").length).toBeGreaterThan(500);
    expect(ok(long.normalize("NFD"))).toBe(long);
  });
  it("allows emoji: ZWJ, VS16, skin tone, keycap, tag-sequence flag", () => {
    for (const e of [
      "👨‍👩‍👧",
      "❤️",
      "👍🏽",
      "1️⃣",
      "🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}",
    ]) {
      expect(ok(e)).toBe(e);
    }
  });
  it("500 code points accepted, 501 refused; 250 emoji (500 UTF-16 units) accepted", () => {
    expect(ok("a".repeat(500))).toHaveLength(500);
    expect(reason("a".repeat(501))).toBe("too_long");
    expect(reason("😀".repeat(501))).toBe("too_long");
    expect(ok("😀".repeat(250))).toBe("😀".repeat(250));
  });
  it("empty, spaces only and newlines only are refused; whitespace is trimmed", () => {
    for (const v of ["", "   ", "\n\n", " \t\n "]) expect(reason(v)).toBe("empty");
    expect(ok("  hi \n")).toBe("hi");
  });
  it("keeps newlines; CRLF and CR become LF", () => {
    expect(ok("a\nb")).toBe("a\nb");
    expect(ok("a\r\nb")).toBe("a\nb");
    expect(ok("a\rb")).toBe("a\nb");
  });
  it("refuses control, format, separator and surrogate characters", () => {
    for (const v of [
      "a\u0000b",
      "a\u0007b",
      "a\tb",
      "a\u007Fb",
      "a\u0085b",
      "a​b",
      "a‮b",
      "a⁦b",
      "a﻿b",
      "a b",
      "a b",
      "a\uD800b",
    ]) {
      expect(reason(v)).toBe("invalid_char");
    }
  });
});

const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";
const ids6 = [1, 2, 3, 4, 5, 6].map(
  (n) => `${n}${n}${n}${n}${n}${n}${n}${n}-1111-4111-8111-111111111111`,
);

describe("parseChatPost", () => {
  it("{ body } alone gives mentions []", () => {
    expect(parseChatPost({ body: "hi" })).toEqual({ ok: true, raw: "hi", mentions: [] });
  });
  it("accepts { body, mentions } with valid entries", () => {
    const mentions = [{ memberId: ID1, start: 0, end: 3 }];
    expect(parseChatPost({ body: "@An", mentions })).toEqual({ ok: true, raw: "@An", mentions });
    expect(parseChatPost({ body: "x", mentions: [] })).toEqual({
      ok: true,
      raw: "x",
      mentions: [],
    });
  });
  it("refuses other shapes", () => {
    for (const v of [null, "x", 1, [], {}, { body: 1 }, { body: "a", x: 1 }, { text: "a" }]) {
      expect(parseChatPost(v)).toEqual({ ok: false });
    }
  });
  it("refuses a non-array mentions, bad entries and more than 20 entries", () => {
    const e = { memberId: ID1, start: 0, end: 3 };
    const bad: unknown[] = [
      "x",
      {},
      [{ ...e, extra: 1 }],
      [{ memberId: ID1, start: 0 }],
      [{ ...e, memberId: "AAAAAAAA-1111-4111-8111-111111111111" }],
      [{ ...e, memberId: "nope" }],
      [{ ...e, start: 0.5 }],
      [{ ...e, start: -1 }],
      [{ ...e, end: "3" }],
      [null],
      Array.from({ length: 21 }, () => e),
    ];
    for (const mentions of bad)
      expect(parseChatPost({ body: "@An", mentions })).toEqual({ ok: false });
    expect(parseChatPost({ body: "x", mentions: Array.from({ length: 20 }, () => e) }).ok).toBe(
      true,
    );
  });
});

describe("checkChatMentions", () => {
  const r = (memberId: string, start: number, end: number) => ({ memberId, start, end });
  const code = (body: string, ranges: ReturnType<typeof r>[]) => {
    const c = checkChatMentions(body, ranges);
    return c.ok ? null : c.code;
  };
  it("6 distinct ids -> too_many_mentions; 5 distinct with repeats -> ok", () => {
    const body = "@a @a @a @a @a @a";
    const six = ids6.map((id, i) => r(id, i * 3, i * 3 + 2));
    expect(code(body, six)).toBe("too_many_mentions");
    const five = [...ids6.slice(0, 5), ids6[0]!].map((id, i) => r(id, i * 3, i * 3 + 2));
    expect(code(body, five)).toBeNull();
  });
  it("out of bounds, end-start < 2, overlap, not starting at '@' -> invalid_mention", () => {
    expect(code("@An", [r(ID1, 0, 4)])).toBe("invalid_mention");
    expect(code("@An", [r(ID1, 0, 1)])).toBe("invalid_mention");
    expect(code("@An @Bo", [r(ID1, 0, 3), r(ID2, 2, 7)])).toBe("invalid_mention");
    expect(code("hi An", [r(ID1, 3, 5)])).toBe("invalid_mention");
    expect(code("@An", [r(ID1, 3, 2)])).toBe("invalid_mention");
  });
  it("ranges are code points of the normalised body (trim, CRLF, emoji/ZWJ before the mention)", () => {
    const prepared = ok("  \u{1F468}\u200D\u{1F469}\r\n@An hi ");
    expect(prepared).toBe("\u{1F468}\u200D\u{1F469}\n@An hi");
    expect(code(prepared, [r(ID1, 4, 7)])).toBeNull();
    // UTF-16 offsets (what a naive client would send) are refused
    expect(code(prepared, [r(ID1, 6, 9)])).toBe("invalid_mention");
  });
  it("NFD raw body: ranges on the NFC body accepted; NFD-based ranges refused", () => {
    const raw = "hi @Nguyễn".normalize("NFD");
    const body = ok(raw);
    expect([...body]).toHaveLength(10);
    expect(code(body, [r(ID1, 3, 10)])).toBeNull();
    expect(code(body, [r(ID1, 3, [...raw].length)])).toBe("invalid_mention");
  });
  it("returns ranges sorted by start; self id allowed", () => {
    const c = checkChatMentions("@An @Bo", [r(ID2, 4, 7), r(ID1, 0, 3)]);
    expect(c).toEqual({ ok: true, value: [r(ID1, 0, 3), r(ID2, 4, 7)] });
  });
});

describe("parseMarkRead", () => {
  it("accepts a message id string", () => {
    expect(parseMarkRead({ lastReadId: "12" })).toEqual({ ok: true, lastReadId: "12" });
  });
  it("refuses other shapes and ids", () => {
    for (const v of [
      "x",
      [],
      null,
      {},
      { lastReadId: "1", x: 1 },
      { lastReadId: 12 },
      { lastReadId: "0" },
      { lastReadId: "01" },
      { lastReadId: "-1" },
      { lastReadId: "9223372036854775808" },
    ]) {
      expect(parseMarkRead(v)).toEqual({ ok: false });
    }
  });
});

describe("prepareChatBody", () => {
  it("maps CRLF and CR to LF, normalises to NFC and trims", () => {
    expect(prepareChatBody("a\r\nb\rc")).toBe("a\nb\nc");
    expect(prepareChatBody("Nguye\u0302\u0303n")).toBe("Nguy\u1ec5n");
    expect(prepareChatBody("  hi \n ")).toBe("hi");
  });
});

describe("parseMuteVoteStart", () => {
  it("takes exactly a message id", () => {
    expect(parseMuteVoteStart({ messageId: "7" })).toEqual({ ok: true, messageId: "7" });
  });
  it("refuses a missing, non-string, 0, too big or extra key", () => {
    for (const v of [
      null,
      [],
      {},
      { messageId: 7 },
      { messageId: "0" },
      { messageId: "99999999999999999999" },
      { messageId: "7", x: 1 },
    ]) {
      expect(parseMuteVoteStart(v)).toEqual({ ok: false });
    }
  });
});
