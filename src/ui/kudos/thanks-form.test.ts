import { describe, expect, it } from "vitest";
import type { KudosBudgetDto } from "@/lib/points/kudos";
import {
  budgetSummary,
  initialThanks,
  sentDate,
  thanksReducer,
  toKudosInput,
  validateThanks,
} from "./thanks-form";

const B: KudosBudgetDto = {
  weeklyBudget: 3,
  used: 1,
  remaining: 2,
  points: 5,
  weekStart: "2026-12-07",
  resetsAt: "2026-12-13T17:00:00.000Z",
};

describe("budgetSummary", () => {
  it("says N of M and flags no budget at 0 or below", () => {
    expect(budgetSummary(B)).toEqual({ text: "Thanks left this week: 2 of 3.", noBudget: false });
    expect(budgetSummary({ ...B, remaining: 0 }).noBudget).toBe(true);
    const neg = budgetSummary({ ...B, remaining: -2 });
    expect(neg.noBudget).toBe(true);
    expect(neg.text).toContain("0 of 3");
  });
});

describe("validateThanks", () => {
  it("empty or whitespace is required", () => {
    expect(validateThanks("   ")).toMatchObject({ ok: false, text: "Enter a reason." });
  });
  it("201 code points or a newline is invalid", () => {
    expect(validateThanks("a".repeat(201))).toMatchObject({ ok: false });
    expect(validateThanks("a\nb")).toMatchObject({ ok: false });
    expect(validateThanks("a".repeat(201))).not.toMatchObject({ text: "Enter a reason." });
  });
  it("NFD Vietnamese is accepted and NFC-normalised; 200 code points with an astral emoji is ok", () => {
    const nfd = "Cảm ơn".normalize("NFD");
    expect(validateThanks(nfd)).toEqual({ ok: true, reason: "Cảm ơn".normalize("NFC") });
    expect(validateThanks("😀".repeat(200)).ok).toBe(true);
  });
});

describe("toKudosInput", () => {
  it("trims and normalises to NFC", () => {
    expect(toKudosInput(`  ${"Cảm ơn".normalize("NFD")} `, "m", "r")).toEqual({
      memberId: "m",
      reason: "Cảm ơn".normalize("NFC"),
      requestId: "r",
    });
  });
});

describe("thanksReducer", () => {
  it("budgetLoaded, submit, sendOk replaces the budget and sets sent", () => {
    let s = thanksReducer(initialThanks, { type: "budgetLoaded", budget: B });
    expect(s.budget).toEqual(B);
    s = thanksReducer({ ...s, error: "x" }, { type: "submit" });
    expect(s).toMatchObject({ submitting: true, error: null });
    s = thanksReducer(s, { type: "sendOk", budget: { ...B, remaining: 1 } });
    expect(s).toMatchObject({ submitting: false, sent: true });
    expect(s.budget?.remaining).toBe(1);
  });
  it("a refusal updates the remaining and keeps the reason text", () => {
    let s = thanksReducer(initialThanks, { type: "budgetLoaded", budget: B });
    s = thanksReducer(s, { type: "reason", value: "Thanks" });
    s = thanksReducer(s, { type: "submit" });
    s = thanksReducer(s, { type: "refused", text: "No", remaining: 0 });
    expect(s).toMatchObject({ submitting: false, error: "No", reason: "Thanks", sent: false });
    expect(s.budget?.remaining).toBe(0);
  });
});

describe("sentDate", () => {
  it("uses the UTC+7 date", () => {
    expect(sentDate("2026-12-31T17:00:00Z")).toBe("2027-01-01");
    expect(sentDate("2026-12-31T16:59:59Z")).toBe("2026-12-31");
  });
  it("returns an invalid ISO string as is", () => {
    expect(sentDate("nope")).toBe("nope");
  });
});
