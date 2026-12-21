import { describe, expect, it } from "vitest";
import type { CelebrationFrom, CelebrationLine } from "@/lib/points/celebration";
import { celebrationCutoffText, celebrationLineText } from "./celebration-lines";

const ci = (first: number | null, early: number | null, isToday = true): CelebrationLine => ({
  kind: "checkin",
  date: "2026-12-10",
  isToday,
  first,
  early,
});
const t = (l: CelebrationLine, cutoff: string | null = "09:00") => celebrationLineText(l, cutoff);

describe("celebration lines", () => {
  it("check-in lines", () => {
    expect(t(ci(2, null)).text).toBe("First check-in +2");
    expect(t(ci(2, 5)).text).toBe("First check-in +2 and before 09:00 +5");
    expect(t(ci(null, 5)).text).toBe("Checked in before 09:00 +5");
  });
  it("unknown cutoff", () => {
    expect(t(ci(null, 5), null).text).toBe("Checked in early +5");
    expect(t(ci(2, 5), null).text).toBe("First check-in +2 and checked in early +5");
  });
  it("not today names the date", () => {
    expect(t(ci(2, null, false)).text).toBe("First check-in +2 on 10 Dec");
  });
  it("no time in any check-in line", () => {
    for (const l of [ci(2, 5, false), ci(null, 5), ci(2, null, false)]) {
      const text = t(l).text.replace("09:00", "");
      expect(text).not.toMatch(/\d\d:\d\d/);
    }
  });
  it("kudos", () => {
    const k = (name: string | null, amount: number, reason: string | null): CelebrationLine => ({
      kind: "kudos",
      amount,
      from: { kind: "person", name },
      reason,
    });
    expect(t(k("Lan", 1, null))).toEqual({ text: "Lan sent you a cookie", quote: null });
    expect(t(k("Lan", 3, "Thanks!"))).toEqual({ text: "Lan sent you 3 cookies", quote: "Thanks!" });
    expect(t(k(null, 3, null)).text).toBe("Someone sent you 3 cookies");
    expect(t(k("Nguyễn Thị Hương", 3, null)).text).toBe("Nguyễn Thị Hương sent you 3 cookies");
  });
  it("gift", () => {
    const g = (from: string | null, amount: number, reason: string | null): CelebrationLine => ({
      kind: "gift",
      amount,
      from,
      reason,
    });
    expect(t(g("Lan", 20, "Thanks!"))).toEqual({
      text: "Lan gave you 20 cookies",
      quote: "Thanks!",
    });
    expect(t(g("Lan", 1, null)).text).toBe("Lan gave you a cookie");
    expect(t(g(null, 3, null)).text).toBe("Someone gave you 3 cookies");
  });
  it("grant", () => {
    const g = (from: CelebrationFrom): CelebrationLine => ({
      kind: "grant",
      amount: 5,
      from,
      reason: "Great",
    });
    expect(t(g({ kind: "person", name: "Minh" }))).toEqual({
      text: "The system gave you 5 cookies",
      quote: "Great",
    });
    expect(t(g({ kind: "person", name: null })).text).toBe("The system gave you 5 cookies");
    expect(t(g({ kind: "system" })).text).toBe("The system gave you 5 cookies");
  });
  it("mission", () => {
    expect(t({ kind: "mission", amount: 20, reason: "Survey" })).toEqual({
      text: "Mission approved +20",
      quote: "Survey",
    });
  });
  it("auto credits", () => {
    expect(t({ kind: "auto", source: "device_return_on_time", amount: 5 }).text).toBe(
      "Device returned on time +5",
    );
    expect(t({ kind: "auto", source: "profile_complete", amount: 10 }).text).toBe(
      "Profile complete +10",
    );
  });
  it("cutoff text", () => {
    expect(celebrationCutoffText({ checkinCutoffMinutes: 540 })).toBe("09:00");
    expect(celebrationCutoffText({ checkinCutoffMinutes: 0 })).toBe("00:00");
    expect(celebrationCutoffText({ checkinCutoffMinutes: 545 })).toBeNull();
    expect(celebrationCutoffText(null)).toBeNull();
  });
});

describe("lottery line text", () => {
  it("names the draw and the amount; no draw number drops it", () => {
    const l = (drawNo: number | null): CelebrationLine => ({
      kind: "lottery",
      amount: 1234,
      drawNo,
      parts: null,
    });
    expect(t(l(12))).toEqual({ text: "SiLoteri draw #12 won +1,234", quote: null });
    expect(t(l(null)).text).toBe("SiLoteri draw won +1,234");
  });

  it("with 2-digit parts: 2-digit only, both, and the singular ticket", () => {
    const l = (amount: number, jackpot: number, n: number): CelebrationLine => ({
      kind: "lottery",
      amount,
      drawNo: 12,
      parts: { jackpot, twoDigitCount: n, twoDigitAmount: amount - jackpot },
    });
    expect(t(l(300, 0, 3)).text).toBe("SiLoteri draw #12: 2 digits × 3 tickets +300");
    expect(t(l(1534, 1234, 3)).text).toBe(
      "SiLoteri draw #12: jackpot +1,234, 2 digits × 3 tickets +300",
    );
    expect(t(l(100, 0, 1)).text).toBe("SiLoteri draw #12: 2 digits × 1 ticket +100");
  });
});
