import { describe, expect, it } from "vitest";
import { isMessageId, parseChatListQuery, parseMentionableQuery } from "./chat-query";

const p = (s: string) => parseChatListQuery(new URLSearchParams(s));

describe("parseChatListQuery", () => {
  it("defaults to limit 50", () => {
    expect(p("")).toEqual({ ok: true, value: { limit: 50 } });
  });
  it("accepts after or before, and the bigint maximum", () => {
    expect(p("after=12")).toEqual({ ok: true, value: { limit: 50, after: "12" } });
    expect(p("before=9223372036854775807")).toEqual({
      ok: true,
      value: { limit: 50, before: "9223372036854775807" },
    });
  });
  it("refuses both cursors", () => {
    expect(p("after=1&before=2").ok).toBe(false);
  });
  it("refuses bad ids and duplicates", () => {
    for (const s of [
      "after=0",
      "after=-1",
      "after=01",
      "after=1.5",
      "after=abc",
      "before=9223372036854775808",
      "after=1&after=2",
    ]) {
      expect(p(s).ok).toBe(false);
    }
  });
  it("limit 1..50 only", () => {
    for (const s of ["limit=0", "limit=51", "limit=x", "limit=1&limit=2"])
      expect(p(s).ok).toBe(false);
    expect(p("limit=1")).toEqual({ ok: true, value: { limit: 1 } });
    expect(p("limit=50")).toEqual({ ok: true, value: { limit: 50 } });
  });
  it("a blank param is absent", () => {
    expect(p("after=&limit=")).toEqual({ ok: true, value: { limit: 50 } });
  });
});

describe("isMessageId", () => {
  it("checks the range", () => {
    expect(isMessageId("1")).toBe(true);
    expect(isMessageId("9223372036854775807")).toBe(true);
    expect(isMessageId("9223372036854775808")).toBe(false);
  });
});

describe("parseChatListQuery deletedAfter", () => {
  it("accepts 0, 5 and the bigint maximum; blank = absent; combines with after and before", () => {
    expect(p("deletedAfter=0")).toEqual({ ok: true, value: { limit: 50, deletedAfter: "0" } });
    expect(p("deletedAfter=5")).toEqual({ ok: true, value: { limit: 50, deletedAfter: "5" } });
    expect(p("deletedAfter=9223372036854775807").ok).toBe(true);
    expect(p("deletedAfter=")).toEqual({ ok: true, value: { limit: 50 } });
    expect(p("after=3&deletedAfter=0")).toEqual({
      ok: true,
      value: { limit: 50, after: "3", deletedAfter: "0" },
    });
    expect(p("before=3&deletedAfter=0").ok).toBe(true);
  });
  it("refuses bad values and duplicates with field deletedAfter", () => {
    for (const s of [
      "deletedAfter=-1",
      "deletedAfter=01",
      "deletedAfter=00",
      "deletedAfter=1.5",
      "deletedAfter=abc",
      "deletedAfter=9223372036854775808",
      "deletedAfter=1&deletedAfter=2",
    ]) {
      expect(p(s)).toEqual({ ok: false, field: "deletedAfter" });
    }
  });
});

describe("parseMentionableQuery", () => {
  const m = (s: string) => parseMentionableQuery(new URLSearchParams(s));
  it("absent or empty gives an empty string", () => {
    expect(m("")).toEqual({ ok: true, value: "" });
    expect(m("q=")).toEqual({ ok: true, value: "" });
  });
  it("normalises to NFC and trims", () => {
    expect(m(`q=${encodeURIComponent("  Nguye\u0302\u0303n ")}`)).toEqual({
      ok: true,
      value: "Nguy\u1EC5n",
    });
  });
  it("accepts 50 code points, refuses 51", () => {
    expect(m(`q=${"a".repeat(50)}`).ok).toBe(true);
    expect(m(`q=${"a".repeat(51)}`)).toEqual({ ok: false, field: "q" });
    expect(m(`q=${encodeURIComponent("\u{1F600}".repeat(50))}`).ok).toBe(true);
  });
  it("refuses a repeated q", () => {
    expect(m("q=a&q=b")).toEqual({ ok: false, field: "q" });
  });
});
