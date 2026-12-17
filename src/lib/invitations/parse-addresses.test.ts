import { describe, expect, it } from "vitest";
import { BULK_MAX, BULK_MAX_TOKENS, parseAddresses } from "./parse-addresses";

const emails = (t: string) =>
  parseAddresses(t)
    .rows.filter((r) => r.status === "valid")
    .map((r) => r.email);

describe("parseAddresses", () => {
  it("splits on commas, semicolons, spaces, tabs and new lines (LF and CRLF)", () => {
    expect(emails("a@x.vn, b@x.vn;c@x.vn d@x.vn\ne@x.vn\r\nf@x.vn\tg@x.vn")).toEqual([
      "a@x.vn",
      "b@x.vn",
      "c@x.vn",
      "d@x.vn",
      "e@x.vn",
      "f@x.vn",
      "g@x.vn",
    ]);
  });

  it("keeps only the address of `Name <a@b.c>`, also with a quoted comma", () => {
    expect(emails('Ann <a@x.vn>, "Lee, Ann" <b@x.vn>\nNguyễn Văn A <c@x.vn>')).toEqual([
      "a@x.vn",
      "b@x.vn",
      "c@x.vn",
    ]);
  });

  it("keeps a bare address next to Name <addr>", () => {
    expect(emails("Ann <a@x.vn> b@x.vn")).toEqual(["a@x.vn", "b@x.vn"]);
    expect(emails("b@x.vn Ann <a@x.vn>")).toEqual(["b@x.vn", "a@x.vn"]);
  });

  it("drops display-name words outside the brackets", () => {
    expect(emails("Ann Lee <a@x.vn>")).toEqual(["a@x.vn"]);
    expect(parseAddresses("Ann Lee <a@x.vn>").rows).toHaveLength(1);
    expect(parseAddresses("<a@x.vn> junk").rows).toHaveLength(1);
  });

  it("keeps a bare token with @ outside brackets even if invalid", () => {
    expect(parseAddresses("Ann <a@x.vn> bad@").rows.map((x) => x.status)).toEqual([
      "valid",
      "invalid",
    ]);
  });

  it("flags an invalid address and accepts a Vietnamese local part", () => {
    const r = parseAddresses("nope, nguyễn@x.vn");
    expect(r.rows.map((x) => x.status)).toEqual(["invalid", "valid"]);
    expect(r.validCount).toBe(1);
  });

  it("case-folds and the first occurrence wins", () => {
    const r = parseAddresses("A@x.vn a@X.vn b@x.vn");
    expect(r.rows.map((x) => [x.email, x.status])).toEqual([
      ["a@x.vn", "valid"],
      ["a@x.vn", "duplicate"],
      ["b@x.vn", "valid"],
    ]);
    expect(r.validCount).toBe(2);
  });

  it("empty or whitespace input has no rows", () => {
    expect(parseAddresses("").rows).toEqual([]);
    expect(parseAddresses(" \n ,; ").rows).toEqual([]);
  });

  it("200 valid is fine, 201 is too many; invalid and duplicates are not counted", () => {
    const mk = (n: number) => Array.from({ length: n }, (_, i) => `u${i}@x.vn`);
    expect(parseAddresses(mk(BULK_MAX).join("\n")).tooMany).toBe(false);
    expect(parseAddresses(mk(BULK_MAX + 1).join("\n")).tooMany).toBe(true);
    const noisy = [...mk(BULK_MAX), ...mk(50), "bad", "bad2"].join("\n");
    const r = parseAddresses(noisy);
    expect(r.validCount).toBe(BULK_MAX);
    expect(r.tooMany).toBe(false);
  });

  it("more than 1000 tokens, or oversized input, is too many", () => {
    const junk = Array.from({ length: BULK_MAX_TOKENS + 1 }, () => "x").join(" ");
    expect(parseAddresses(junk).tooMany).toBe(true);
    expect(parseAddresses("a".repeat(60_001)).tooMany).toBe(true);
  });
});
