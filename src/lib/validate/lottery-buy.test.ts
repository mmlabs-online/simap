import { describe, expect, it } from "vitest";
import { validateBuyTicketsBody } from "./lottery-buy";

const R = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const D = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";
const good = { requestId: R, drawId: D, numbers: ["000", "007", "999"] };

describe("validateBuyTicketsBody", () => {
  it("accepts the body, 500 distinct numbers and expectedPrice 1 / 1000", () => {
    expect(validateBuyTicketsBody(good)).toEqual({
      ok: true,
      value: { ...good, expectedPrice: null },
    });
    const all = Array.from({ length: 500 }, (_, i) => String(i).padStart(3, "0"));
    expect(validateBuyTicketsBody({ ...good, numbers: all }).ok).toBe(true);
    for (const expectedPrice of [1, 1000])
      expect(validateBuyTicketsBody({ ...good, expectedPrice })).toMatchObject({
        ok: true,
        value: { expectedPrice },
      });
  });
  it("refuses everything else", () => {
    const bad: unknown[] = [
      null,
      [],
      { requestId: R, drawId: D },
      { requestId: R, numbers: ["001"] },
      { ...good, extra: 1 },
      { ...good, requestId: R.toUpperCase() },
      { ...good, drawId: "x" },
      { ...good, numbers: "007" },
      { ...good, numbers: [] },
      { ...good, numbers: Array.from({ length: 501 }, (_, i) => String(i).padStart(3, "0")) },
      ...["7", "1000", "-01", 7, " 07", "0a1"].map((n) => ({ ...good, numbers: [n] })),
      { ...good, numbers: ["007", "007"] },
      ...[0, 1001, 1.5, "10", null].map((expectedPrice) => ({ ...good, expectedPrice })),
    ];
    for (const b of bad) expect(validateBuyTicketsBody(b).ok).toBe(false);
  });
});
