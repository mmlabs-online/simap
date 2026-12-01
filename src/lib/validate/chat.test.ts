import { describe, expect, it } from "vitest";
import { normalizeChatBody, parseChatPost, parseMarkRead, prepareChatBody } from "./chat";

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

describe("parseChatPost", () => {
  it("accepts exactly { body: string }", () => {
    expect(parseChatPost({ body: "hi" })).toEqual({ ok: true, raw: "hi" });
  });
  it("refuses other shapes", () => {
    for (const v of [null, "x", 1, [], {}, { body: 1 }, { body: "a", x: 1 }, { text: "a" }]) {
      expect(parseChatPost(v)).toEqual({ ok: false });
    }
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
