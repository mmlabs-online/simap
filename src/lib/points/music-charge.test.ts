import { describe, expect, it } from "vitest";
import { musicChargePlan } from "./music-charge";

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
