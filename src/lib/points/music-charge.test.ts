import { describe, expect, it } from "vitest";
import { musicChargePlan, planSkip } from "./music-charge";

const add = (o: Partial<Parameters<typeof musicChargePlan>[0]> = {}) =>
  musicChargePlan({ enabled: true, prices: { queue: 1 }, expectedPrice: null, spend: 5, ...o });

describe("musicChargePlan", () => {
  it("points off: no rows, no checks, expectedPrice and balance ignored", () => {
    expect(add({ enabled: false, expectedPrice: 99, spend: -5 })).toEqual({
      ok: true,
      rows: [],
      paidUpload: 0,
      paidQueue: 0,
      total: 0,
    });
  });

  it("add at queue price 1: one music_queue row of -1, paidQueue 1", () => {
    expect(add()).toEqual({
      ok: true,
      rows: [{ source: "music_queue", amount: -1 }],
      paidUpload: 0,
      paidQueue: 1,
      total: 1,
    });
  });

  it("upload 1 + 1: music_upload -1 and music_queue -1, total 2", () => {
    expect(add({ prices: { upload: 1, queue: 1 } })).toEqual({
      ok: true,
      rows: [
        { source: "music_upload", amount: -1 },
        { source: "music_queue", amount: -1 },
      ],
      paidUpload: 1,
      paidQueue: 1,
      total: 2,
    });
  });

  it("a price of 0 writes no row for that part; total 0 needs no balance (spend -5 passes)", () => {
    expect(add({ prices: { queue: 0 }, spend: -5 })).toMatchObject({
      ok: true,
      rows: [],
      total: 0,
    });
    expect(add({ prices: { upload: 0, queue: 2 } })).toMatchObject({
      rows: [{ source: "music_queue", amount: -2 }],
      paidUpload: 0,
    });
  });

  it("expectedPrice equal passes; different is price_changed, checked before not_enough_points", () => {
    expect(add({ expectedPrice: 1 }).ok).toBe(true);
    expect(add({ expectedPrice: 0 })).toEqual({ ok: false, code: "price_changed" });
    expect(add({ expectedPrice: 2, spend: 0 })).toEqual({ ok: false, code: "price_changed" });
    expect(add({ prices: { upload: 1, queue: 1 }, expectedPrice: 1 })).toEqual({
      ok: false,
      code: "price_changed",
    });
  });

  it("spend == total passes; spend < total is not_enough_points", () => {
    expect(add({ spend: 1 }).ok).toBe(true);
    expect(add({ spend: 0 })).toEqual({ ok: false, code: "not_enough_points" });
    expect(add({ prices: { upload: 1, queue: 1 }, spend: 1 })).toEqual({
      ok: false,
      code: "not_enough_points",
    });
  });
});

describe("planSkip", () => {
  const skip = (o: Partial<Parameters<typeof planSkip>[0]> = {}) =>
    planSkip({
      own: false,
      enabled: true,
      skipPrice: 2,
      expectedPrice: null,
      spend: 5,
      paid: 1,
      ...o,
    });

  it("own item is free with no refund, points on or off, any expectedPrice", () => {
    for (const enabled of [true, false])
      expect(skip({ own: true, enabled, expectedPrice: 99, spend: -5 })).toEqual({
        ok: true,
        charge: 0,
        refund: 0,
      });
  });

  it("another's item with points off is not_allowed before any price or balance check", () => {
    expect(skip({ enabled: false, expectedPrice: 99, spend: -5 })).toEqual({
      ok: false,
      code: "not_allowed",
    });
  });

  it("expectedPrice mismatch is price_changed, checked before not_enough_points; null skips the check", () => {
    expect(skip({ expectedPrice: 3, spend: 0 })).toEqual({ ok: false, code: "price_changed" });
    expect(skip({ expectedPrice: 2 }).ok).toBe(true);
    expect(skip({ expectedPrice: null }).ok).toBe(true);
  });

  it("spend == price passes, spend < price is not_enough_points; price 0 needs no balance and still refunds", () => {
    expect(skip({ spend: 2 })).toEqual({ ok: true, charge: 2, refund: 1 });
    expect(skip({ spend: 1 })).toEqual({ ok: false, code: "not_enough_points" });
    expect(skip({ skipPrice: 0, spend: -5 })).toEqual({ ok: true, charge: 0, refund: 1 });
  });

  it("refund = ceil(paid / 2): 0->0, 1->1, 2->1, 3->2, 1000->500", () => {
    const r = (paid: number) => (skip({ paid }) as { refund: number }).refund;
    expect([0, 1, 2, 3, 1000].map(r)).toEqual([0, 1, 1, 2, 500]);
  });
});
