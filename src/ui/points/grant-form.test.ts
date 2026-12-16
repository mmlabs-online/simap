import { describe, expect, it } from "vitest";
import {
  canGrantTo,
  limitsSummary,
  reasonLength,
  toGrantInput,
  validateGrantForm,
  type GrantLimits,
} from "./grant-form";

const manager: GrantLimits = { perGrantCap: 50, weeklyBudget: 300, used: 50, remaining: 30 };
const admin: GrantLimits = { perGrantCap: 500, weeklyBudget: null, used: null, remaining: null };
const check = (amount: string, reason = "Thanks", limits: GrantLimits | null = manager) =>
  validateGrantForm({ amount, reason }, limits);

describe("validateGrantForm", () => {
  it("amount must be a whole positive number", () => {
    for (const a of ["", "0", "-5", "1.5", "1e3", "abc"]) {
      expect(check(a)).toMatchObject({ ok: false, field: "amount" });
    }
    expect(check(" 20 ")).toEqual({ ok: true, amount: 20, reason: "Thanks" });
  });

  it("checks the cap, then the remaining budget", () => {
    expect(check("30")).toMatchObject({ ok: true });
    expect(check("31")).toMatchObject({
      ok: false,
      text: expect.stringContaining("30 cookies left"),
    });
    expect(check("51")).toMatchObject({ ok: false, text: expect.stringContaining("at most 50") });
    expect(check("500", "x", admin)).toMatchObject({ ok: true });
    expect(check("501", "x", admin)).toMatchObject({ ok: false, field: "amount" });
  });

  it("reason is 1 to 200 code points after NFC", () => {
    expect(check("1", "")).toMatchObject({ ok: false, field: "reason" });
    expect(check("1", "   ")).toMatchObject({ ok: false, field: "reason" });
    expect(check("1", "a".repeat(201))).toMatchObject({ ok: false, field: "reason" });
    expect(check("1", "a".repeat(200))).toMatchObject({ ok: true });
    const nfd = "Cảm ơn bạn".normalize("NFD");
    expect(reasonLength(nfd)).toBe("Cảm ơn bạn".normalize("NFC").length);
  });

  it("toGrantInput gives a number amount and the NFC trimmed reason", () => {
    const nfd = " Cảm ơn ".normalize("NFD");
    expect(toGrantInput({ amount: " 20 ", reason: nfd }, "m1", "r1")).toEqual({
      memberId: "m1",
      amount: 20,
      reason: "Cảm ơn".normalize("NFC"),
      requestId: "r1",
    });
  });
});

describe("canGrantTo / limitsSummary", () => {
  it("only active members that have not left and have no removal pending", () => {
    const ok = { status: "active", leftOrgAt: null, removalPending: false } as const;
    expect(canGrantTo(ok)).toBe(true);
    expect(canGrantTo({ ...ok, status: "deactivated" })).toBe(false);
    expect(canGrantTo({ ...ok, leftOrgAt: "2026-12-01" })).toBe(false);
    expect(canGrantTo({ ...ok, removalPending: true })).toBe(false);
  });

  it("summarises Manager and Admin limits", () => {
    expect(limitsSummary({ perGrantCap: 50, weeklyBudget: 300, used: 50, remaining: 250 })).toEqual(
      {
        text: "Remaining this week: 250 of 300 cookies. Up to 50 cookies per grant.",
        noBudget: false,
      },
    );
    expect(limitsSummary({ ...manager, remaining: 0 }).noBudget).toBe(true);
    expect(limitsSummary(admin)).toEqual({
      text: "Up to 500 cookies per grant. No weekly limit.",
      noBudget: false,
    });
  });
});
