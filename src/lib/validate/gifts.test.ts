import { describe, expect, it } from "vitest";
import { giftMessage, validateGiftBody } from "./points";

const M = "11111111-1111-4111-8111-111111111111";
const R = "22222222-2222-4222-8222-222222222222";
const base = { memberId: M, amount: 5, requestId: R };

describe("validateGiftBody (PTS-16)", () => {
  it("accepts the body with and without a message; an empty message is null", () => {
    expect(validateGiftBody(base)).toEqual({ ok: true, value: { ...base, message: null } });
    expect(validateGiftBody({ ...base, message: "Thanks" })).toEqual({
      ok: true,
      value: { ...base, message: "Thanks" },
    });
    for (const message of [null, "", "  "]) {
      expect(validateGiftBody({ ...base, message })).toEqual({
        ok: true,
        value: { ...base, message: null },
      });
    }
  });

  it("NFC-normalises and trims; counts code points, not UTF-16 units", () => {
    const decomposed = "e\u0323\u0302".repeat(200);
    const r = validateGiftBody({ ...base, message: ` ${decomposed} ` });
    expect(r.ok && r.value.message).toBe("\u1ec7".repeat(200));
    expect(validateGiftBody({ ...base, message: "😀".repeat(200) }).ok).toBe(true);
    expect(validateGiftBody({ ...base, message: "x".repeat(201) })).toEqual({
      ok: false,
      field: "message",
    });
  });

  it("refuses control and format characters in the message", () => {
    for (const message of ["a\nb", "a\u200bb"]) {
      expect(validateGiftBody({ ...base, message })).toEqual({ ok: false, field: "message" });
    }
    expect(giftMessage("ok")).toBe("ok");
  });

  it("amount must be a whole number from 1 to 2147483647", () => {
    for (const amount of [0, -1, 1.5, 2147483648, NaN]) {
      expect(validateGiftBody({ ...base, amount })).toEqual({ ok: false, field: "amount" });
    }
    expect(validateGiftBody({ ...base, amount: 1 }).ok).toBe(true);
    expect(validateGiftBody({ ...base, amount: 2147483647 }).ok).toBe(true);
    expect(validateGiftBody({ ...base, amount: "5" })).toEqual({ ok: false, field: "body" });
  });

  it("wrong shape is body", () => {
    const bad: unknown[] = [
      { ...base, extra: 1 },
      { memberId: M, amount: 5 },
      { ...base, memberId: M.replaceAll("-", "") },
      { ...base, message: 5 },
      null,
      [],
      "x",
    ];
    for (const b of bad) expect(validateGiftBody(b)).toEqual({ ok: false, field: "body" });
  });
});
