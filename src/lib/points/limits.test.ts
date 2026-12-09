import { describe, expect, it } from "vitest";
import { POINTS_DEFAULTS } from "./settings";
import { checkGrantLimit, remainingBudget } from "./limits";

const manager = (amount: number, usedThisMonth: number, settings = POINTS_DEFAULTS) =>
  checkGrantLimit({ tier: "manager", amount, settings, usedThisMonth });

describe("checkGrantLimit", () => {
  it("Manager: cap ok, cap+1 per_grant with cap and remaining", () => {
    expect(manager(50, 0)).toEqual({ ok: true });
    expect(manager(51, 0)).toEqual({ ok: false, limit: "per_grant", cap: 50, remaining: 300 });
  });
  it("Manager: monthly budget", () => {
    expect(manager(10, 290)).toEqual({ ok: true });
    expect(manager(11, 290)).toEqual({ ok: false, limit: "monthly", cap: 300, remaining: 10 });
    expect(manager(5, 320)).toEqual({ ok: false, limit: "monthly", cap: 300, remaining: 0 });
    expect(manager(5, 0, { ...POINTS_DEFAULTS, managerMonthlyBudget: 0 })).toEqual({
      ok: false,
      limit: "monthly",
      cap: 0,
      remaining: 0,
    });
  });
  it("Admin: adminGrantCap ok, +1 per_grant with remaining null; usage ignored", () => {
    const a = (amount: number, usedThisMonth: number) =>
      checkGrantLimit({ tier: "admin", amount, settings: POINTS_DEFAULTS, usedThisMonth });
    expect(a(500, 100000)).toEqual({ ok: true });
    expect(a(501, 0)).toEqual({ ok: false, limit: "per_grant", cap: 500, remaining: null });
  });
  it("remainingBudget never negative", () => {
    expect(remainingBudget(300, 400)).toBe(0);
    expect(remainingBudget(300, 100)).toBe(200);
  });
});
