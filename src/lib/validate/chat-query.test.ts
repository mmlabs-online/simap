import { describe, expect, it } from "vitest";
import { isMessageId, parseChatListQuery } from "./chat-query";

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
