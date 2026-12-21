import { describe, expect, it } from "vitest";
import { giftRefusal } from "./gifts";

const base = { senderId: "a", recipientId: "b", recipient: { active: true }, amount: 5, spend: 10 };

describe("giftRefusal (PTS-16)", () => {
  it("allows an amount up to the balance", () => {
    expect(giftRefusal(base)).toBeNull();
    expect(giftRefusal({ ...base, amount: 10 })).toBeNull();
  });
  it("order: self, then not_found, then not_enough_points", () => {
    expect(giftRefusal({ ...base, recipientId: "a", recipient: null, spend: 0 })).toBe("self_gift");
    expect(giftRefusal({ ...base, recipient: null, spend: 0 })).toBe("not_found");
    expect(giftRefusal({ ...base, recipient: { active: false }, spend: 0 })).toBe("not_found");
    expect(giftRefusal({ ...base, amount: 11 })).toBe("not_enough_points");
  });
  it("a balance of 0 or less refuses any amount", () => {
    expect(giftRefusal({ ...base, spend: 0, amount: 1 })).toBe("not_enough_points");
    expect(giftRefusal({ ...base, spend: -3, amount: 1 })).toBe("not_enough_points");
  });
});
