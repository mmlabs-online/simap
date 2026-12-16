import { describe, expect, it } from "vitest";
import { planPurchase } from "./buy-plan";

const base = {
  numbers: [1, 2, 3],
  held: [] as number[],
  price: 10,
  expectedPrice: null,
  spend: 100,
};

describe("planPurchase", () => {
  it("number_taken when any requested number is held", () => {
    expect(planPurchase({ ...base, held: [2] })).toEqual({ ok: false, code: "number_taken" });
    expect(planPurchase({ ...base, held: [4, 5] })).toEqual({ ok: true, total: 30 });
  });
  it("ticket_cap at 500 per member with the remaining count", () => {
    const held = (n: number) => Array.from({ length: n }, (_, i) => 500 + i);
    expect(planPurchase({ ...base, held: held(498) })).toEqual({
      ok: false,
      code: "ticket_cap",
      cap: 500,
      remaining: 2,
    });
    expect(planPurchase({ ...base, numbers: [1], held: held(500) })).toMatchObject({
      code: "ticket_cap",
      remaining: 0,
    });
    expect(planPurchase({ ...base, numbers: [1], held: held(499), spend: 10 }).ok).toBe(true);
    const all = Array.from({ length: 500 }, (_, i) => i);
    expect(planPurchase({ ...base, numbers: all, spend: 5000 })).toEqual({ ok: true, total: 5000 });
  });
  it("price_changed only when expectedPrice is given and differs", () => {
    expect(planPurchase({ ...base, expectedPrice: 11 })).toEqual({
      ok: false,
      code: "price_changed",
    });
    expect(planPurchase({ ...base, expectedPrice: 10 }).ok).toBe(true);
    expect(planPurchase({ ...base, expectedPrice: null }).ok).toBe(true);
  });
  it("not_enough_points: 29 for 3 x 10 refused, 30 ok", () => {
    expect(planPurchase({ ...base, spend: 29 })).toEqual({ ok: false, code: "not_enough_points" });
    expect(planPurchase({ ...base, spend: 30 })).toEqual({ ok: true, total: 30 });
  });
  it("order: number_taken, ticket_cap, price_changed, not_enough_points", () => {
    const held = Array.from({ length: 499 }, (_, i) => 500 + i);
    const all = { ...base, held: [...held, 1], expectedPrice: 11, spend: 0 };
    expect(planPurchase(all)).toMatchObject({ code: "number_taken" });
    expect(planPurchase({ ...all, held })).toMatchObject({ code: "ticket_cap" });
    expect(planPurchase({ ...all, held: [] })).toMatchObject({ code: "price_changed" });
    expect(planPurchase({ ...all, held: [], expectedPrice: null })).toMatchObject({
      code: "not_enough_points",
    });
  });
});
