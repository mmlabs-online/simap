import { describe, expect, it } from "vitest";
import { validateBulkAssign, validateBulkIds } from "./device-bulk";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const M = U(999);
const TODAY = "2026-12-03";

describe("validateBulkIds", () => {
  it("valid list returns unique ids in first-seen order", () => {
    expect(validateBulkIds({ ids: [U(2), U(1), U(2)] })).toEqual({ ok: true, value: [U(2), U(1)] });
  });
  it("empty array is bulk_empty; 1,001 entries is bulk_too_many even as copies of one id", () => {
    expect(validateBulkIds({ ids: [] })).toMatchObject({ ok: false, code: "bulk_empty" });
    expect(validateBulkIds({ ids: Array(1001).fill(U(1)) })).toMatchObject({
      ok: false,
      code: "bulk_too_many",
    });
  });
  it("exactly 1,000 is ok", () => {
    const ids = Array.from({ length: 1000 }, (_, i) => U(i + 1));
    expect(validateBulkIds({ ids })).toMatchObject({ ok: true });
  });
  it("non-array, non-UUID, upper-case UUID and number entries are invalid_request", () => {
    for (const ids of [
      "x",
      null,
      ["nope"],
      ["AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"],
      [5],
      [U(1), 1],
    ]) {
      expect(validateBulkIds({ ids })).toMatchObject({ ok: false, code: "invalid_request" });
    }
  });
  it("body: not an object, null, array, unknown key are invalid_request", () => {
    for (const b of ["x", null, [], { ids: [U(1)], extra: 1 }]) {
      expect(validateBulkIds(b)).toMatchObject({ ok: false, code: "invalid_request" });
    }
  });
});

describe("validateBulkAssign", () => {
  it("returns ids and the assign value; note and expiresOn default to null", () => {
    expect(validateBulkAssign({ ids: [U(1)], memberId: M }, TODAY)).toEqual({
      ok: true,
      value: { ids: [U(1)], assign: { memberId: M, note: null, expiresOn: null } },
    });
  });
  it("unknown key ownerId, missing ids and missing memberId are invalid_request", () => {
    for (const b of [{ ids: [U(1)], memberId: M, ownerId: M }, { memberId: M }, { ids: [U(1)] }]) {
      expect(validateBulkAssign(b, TODAY)).toMatchObject({ ok: false, code: "invalid_request" });
    }
  });
  it("note over 500 chars, past expiresOn and a bad date are invalid_request", () => {
    for (const extra of [
      { note: "x".repeat(501) },
      { expiresOn: "2026-12-02" },
      { expiresOn: "2026-13-40" },
    ]) {
      expect(validateBulkAssign({ ids: [U(1)], memberId: M, ...extra }, TODAY)).toMatchObject({
        ok: false,
        code: "invalid_request",
      });
    }
  });
  it("ids errors keep their code", () => {
    expect(validateBulkAssign({ ids: [], memberId: M }, TODAY)).toMatchObject({
      code: "bulk_empty",
    });
  });
  it("keeps Vietnamese diacritics in the note", () => {
    const r = validateBulkAssign(
      { ids: [U(1)], memberId: M, note: "Máy của Nguyễn Văn Ánh", expiresOn: "2026-12-31" },
      TODAY,
    );
    expect(r).toMatchObject({
      ok: true,
      value: { assign: { note: "Máy của Nguyễn Văn Ánh", expiresOn: "2026-12-31" } },
    });
  });
});
