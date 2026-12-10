import { describe, expect, it } from "vitest";
import { encodeCursor } from "@/lib/audit/cursor";
import { parseAnnouncementHistoryQuery, validateAnnouncementPublish } from "./announcement";

const REQ = "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b";
const ok = (o: Record<string, unknown> = {}) =>
  validateAnnouncementPublish({ requestId: REQ, title: "T", body: "B", ...o });
const code = (r: ReturnType<typeof ok>) => (r.ok ? null : r.code);

describe("validateAnnouncementPublish", () => {
  it("accepts a minimal valid input; versionLabel absent, null or whitespace-only -> null", () => {
    expect(ok()).toEqual({
      ok: true,
      value: { requestId: REQ, title: "T", versionLabel: null, body: "B" },
    });
    for (const versionLabel of [null, "   "]) {
      const r = ok({ versionLabel });
      expect(r.ok && r.value.versionLabel).toBeNull();
    }
    const r = ok({ versionLabel: " v1.2 " });
    expect(r.ok && r.value.versionLabel).toBe("v1.2");
  });

  it("trims (incl. NBSP and newlines at the ends), converts CRLF/CR to LF, keeps inner body line breaks", () => {
    const r = ok({ title: "  Hi \n", body: "\n a\r\nb\rc\n\nd  " });
    expect(r.ok && r.value.title).toBe("Hi");
    expect(r.ok && r.value.body).toBe("a\nb\nc\n\nd");
  });

  it("stores NFD Vietnamese as NFC and counts after NFC", () => {
    const nfd = "Nguyễn";
    const r = ok({ title: nfd });
    expect(r.ok && r.value.title).toBe("Nguyễn");
    expect(code(ok({ title: "ê".repeat(80) }))).toBeNull(); // 80 NFC code points, 160 NFD
  });

  it("counts code points: title 80/81, label 20/21, body 2000/2001, with emoji and combining marks", () => {
    expect(code(ok({ title: "😀".repeat(80) }))).toBeNull();
    expect(code(ok({ title: "😀".repeat(81) }))).toBe("invalid_title");
    expect(code(ok({ title: "a".repeat(80) }))).toBeNull();
    expect(code(ok({ title: "a".repeat(81) }))).toBe("invalid_title");
    expect(code(ok({ versionLabel: "😀".repeat(20) }))).toBeNull();
    expect(code(ok({ versionLabel: "😀".repeat(21) }))).toBe("invalid_version_label");
    expect(code(ok({ body: "😀".repeat(2000) }))).toBeNull();
    expect(code(ok({ body: "😀".repeat(2001) }))).toBe("invalid_body");
    expect(code(ok({ title: "á".repeat(80) }))).toBeNull(); // composes to á (NFC)
    expect(code(ok({ title: "ạ́".repeat(40) + "b".repeat(41) }))).toBe("invalid_title");
  });

  it("refuses format characters (bidi, ZWSP, ZWNJ, BOM, WJ) in title, label and body", () => {
    const bad = [
      ...[0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069],
      0x200b,
      0x200c,
      0x2060,
      0xfeff,
    ].map((c) => `a${String.fromCodePoint(c)}b`);
    for (const t of bad) {
      expect(code(ok({ title: t }))).toBe("invalid_title");
      expect(code(ok({ versionLabel: t }))).toBe("invalid_version_label");
      expect(code(ok({ body: t }))).toBe("invalid_body");
    }
  });

  it("keeps ZWJ emoji sequences and tag-flag emoji", () => {
    const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}";
    const england = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
    for (const t of [family, england]) {
      expect(code(ok({ title: t, versionLabel: t, body: t }))).toBeNull();
    }
    expect(code(ok({ title: family.repeat(16) + "a".repeat(80 - 16 * 5) }))).toBeNull();
    expect(code(ok({ title: family.repeat(16) + "a".repeat(81 - 16 * 5) }))).toBe("invalid_title");
  });

  it("refuses an empty or whitespace-only title or body", () => {
    expect(code(ok({ title: "" }))).toBe("invalid_title");
    expect(code(ok({ title: " \n " }))).toBe("invalid_title");
    expect(code(ok({ body: "" }))).toBe("invalid_body");
    expect(code(ok({ body: "  " }))).toBe("invalid_body");
  });

  it("refuses a line break or control character in title or label; body keeps \\n and \\t", () => {
    expect(code(ok({ title: "a\nb" }))).toBe("invalid_title");
    expect(code(ok({ title: "a\u0000b" }))).toBe("invalid_title");
    expect(code(ok({ versionLabel: "a\nb" }))).toBe("invalid_version_label");
    expect(code(ok({ versionLabel: "a\tb" }))).toBe("invalid_version_label");
    const r = ok({ body: "a\n\tb" });
    expect(r.ok && r.value.body).toBe("a\n\tb");
    expect(code(ok({ body: "a\u0000b" }))).toBe("invalid_body");
    expect(code(ok({ body: "a\u0007b" }))).toBe("invalid_body");
  });

  it("refuses a non-object, array, extra or missing key, non-string field, non-canonical requestId", () => {
    for (const v of [null, "x", 1, [], [{}]]) {
      expect(validateAnnouncementPublish(v)).toEqual({ ok: false, code: "invalid_request" });
    }
    const full = { requestId: REQ, title: "T", body: "B" };
    expect(code(ok({ extra: 1 }))).toBe("invalid_request");
    for (const k of ["requestId", "title", "body"]) {
      const { [k as keyof typeof full]: _omit, ...rest } = full;
      expect(validateAnnouncementPublish(rest)).toEqual({ ok: false, code: "invalid_request" });
    }
    expect(code(ok({ title: 1 }))).toBe("invalid_request");
    expect(code(ok({ body: null }))).toBe("invalid_request");
    expect(code(ok({ versionLabel: 3 }))).toBe("invalid_request");
    expect(code(ok({ requestId: REQ.toUpperCase() }))).toBe("invalid_request");
    expect(code(ok({ requestId: "nope" }))).toBe("invalid_request");
  });
});

describe("parseAnnouncementHistoryQuery", () => {
  const p = (s: string) => parseAnnouncementHistoryQuery(new URLSearchParams(s));
  it("defaults the limit to 20; 1 and 50 ok; 0, 51, abc and a repeated param refused", () => {
    expect(p("")).toEqual({ ok: true, value: { limit: 20 } });
    expect(p("limit=1")).toEqual({ ok: true, value: { limit: 1 } });
    expect(p("limit=50")).toEqual({ ok: true, value: { limit: 50 } });
    for (const s of ["limit=0", "limit=51", "limit=abc", "limit=1&limit=2"]) {
      expect(p(s)).toEqual({ ok: false, field: "limit" });
    }
    expect(p("cursor=a&cursor=b")).toEqual({ ok: false, field: "cursor" });
  });

  it("round-trips a valid cursor and refuses a bad one", () => {
    const cursor = { at: "2026-12-09T10:00:00.123456Z", id: REQ };
    expect(p(`cursor=${encodeCursor(cursor)}`)).toEqual({ ok: true, value: { limit: 20, cursor } });
    expect(p("cursor=!!!")).toEqual({ ok: false, field: "cursor" });
    expect(p("cursor=e30")).toEqual({ ok: false, field: "cursor" });
  });
});
