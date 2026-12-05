import { describe, expect, it } from "vitest";
import { validateWardrobeItemPatch, validateWardrobeOrder } from "./wardrobe";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const e400 = { ok: false, status: 400, code: "invalid_request" };
const e422 = { ok: false, status: 422, code: "invalid_option" };
const eOrder = { ok: false, status: 422, code: "invalid_order" };

describe("validateWardrobeItemPatch", () => {
  it("trims the name and accepts hidden", () => {
    expect(validateWardrobeItemPatch({ name: "  Cap  ", hidden: true })).toEqual({
      ok: true,
      value: { name: "Cap", hidden: true },
    });
  });
  it("refuses a blank or over-long name with 422", () => {
    expect(validateWardrobeItemPatch({ name: "   " })).toEqual(e422);
    expect(validateWardrobeItemPatch({ name: "x".repeat(41) })).toEqual(e422);
  });
  it("refuses wrong shapes with 400", () => {
    for (const b of [
      { name: 1 },
      { hidden: "yes" },
      {},
      { orgId: "x" },
      { name: "a", slot: "face" },
      { recolourable: true },
      [],
      null,
    ]) {
      expect(validateWardrobeItemPatch(b)).toEqual(e400);
    }
  });
});

describe("validateWardrobeOrder", () => {
  it("accepts a slot and ids", () => {
    expect(validateWardrobeOrder({ slot: "face", ids: [U(1), U(2)] })).toEqual({
      ok: true,
      value: { slot: "face", ids: [U(1), U(2)] },
    });
  });
  it("refuses an unknown slot with 422 invalid_option", () => {
    expect(validateWardrobeOrder({ slot: "hat", ids: [U(1)] })).toEqual(e422);
  });
  it("refuses wrong shapes with 400", () => {
    for (const b of [
      { ids: [U(1)] },
      { slot: "face" },
      { slot: "face", ids: "x" },
      { slot: "face", ids: [U(1)], orgId: "x" },
      null,
      [],
    ]) {
      expect(validateWardrobeOrder(b)).toEqual(e400);
    }
  });
  it("refuses bad id lists with 422 invalid_order", () => {
    for (const ids of [[], [U(1), U(1)], ["nope"], Array.from({ length: 101 }, (_, i) => U(i))]) {
      expect(validateWardrobeOrder({ slot: "face", ids })).toEqual(eOrder);
    }
  });
});
