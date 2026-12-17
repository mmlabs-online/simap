import { describe, expect, it } from "vitest";
import {
  KIOSK_BUBBLE_CHARS,
  blinkWindowMs,
  COUNT_MS,
  countUp,
  digitsAt,
  kioskTicking,
  kioskView,
  kioskViewKey,
  lampsLit,
  momentEnd,
  momentPhase,
  nextMoment,
  rollDigit,
  ROLL_MS,
  ROLL_STOPS_MS,
  MOMENT_MS,
  type KioskMoment,
} from "./kiosk-view";
import { countdownText } from "./led";

import type { LotteryStateDto, ResultDto, UnsettledDrawDto } from "./types";

/** Test builders for SiLoteri DTOs. */
export const draw = (over: Partial<UnsettledDrawDto> = {}): UnsettledDrawDto => ({
  id: "d1",
  drawNo: 12,
  openedAt: "2026-12-15T05:00:00Z",
  salesCloseAt: "2026-12-15T08:59:00Z",
  drawAt: "2026-12-15T09:00:00Z",
  ticketPrice: 5,
  jackpot: 1200,
  jackpotPending: false,
  commitment: "a".repeat(64),
  myTickets: [],
  myRemaining: 500,
  ...over,
});

export const result = (over: Partial<ResultDto> = {}): ResultDto => ({
  id: "r1",
  drawNo: 11,
  drawAt: "2026-12-15T05:00:00Z",
  settledAt: "2026-12-15T05:00:01Z",
  number: "472",
  salt: "salt-11",
  commitment: "b".repeat(64),
  jackpot: 900,
  winningTicketCount: 2,
  prizePerTicket: 450,
  remainder: 0,
  winners: null,
  ...over,
});

export const lotteryState = (over: Partial<LotteryStateDto> = {}): LotteryStateDto => ({
  serverNow: "2026-12-15T08:00:00Z",
  orgId: "org-1",
  enabled: true,
  pointsOn: true,
  settings: {
    intervalHours: 4,
    intervalMinutes: 240,
    ticketPrice: 5,
    showWinnerNames: false,
    twoDigitPrize: 100,
  },
  maxTicketsPerMember: 500,
  kiosk: { roomId: "r1", roomCode: "R1", roomName: "Room", tileX: 5, tileY: 5, w: 2, h: 1 },
  kioskClosed: false,
  selling: draw(),
  closing: null,
  results: [],
  myResults: [],
  settling: false,
  ...over,
});

const T0 = Date.parse("2026-12-15T09:00:01Z");
const res = result({ id: "r12", drawNo: 12, number: "472", settledAt: "2026-12-15T09:00:01Z" });
const moment = { result: res, t0: T0 };
const before = lotteryState({ results: [result({ id: "r11" })] });
const after = lotteryState({ results: [res, result({ id: "r11" })] });

describe("nextMoment", () => {
  it("first state -> null (late viewer, panel only)", () => {
    expect(nextMoment(null, after, T0 + 1000, null)).toBeNull();
  });
  it("a new result inside the window starts a moment at settledAt", () => {
    expect(nextMoment(before, after, T0 + 1000, null)).toEqual({ result: res, t0: T0 });
  });
  it("at 10 s or later -> null", () => {
    expect(nextMoment(before, after, T0 + MOMENT_MS - 1, null)).not.toBeNull();
    expect(nextMoment(before, after, T0 + MOMENT_MS, null)).toBeNull();
  });
  it("same id as played, same results[0], or bad settledAt -> null", () => {
    expect(nextMoment(before, after, T0, "r12")).toBeNull();
    expect(nextMoment(after, after, T0, null)).toBeNull();
    const bad = lotteryState({ results: [{ ...res, settledAt: "x" }] });
    expect(nextMoment(before, bad, T0, null)).toBeNull();
  });
  it("two new results at once -> only results[0]", () => {
    const two = lotteryState({ results: [res, result({ id: "r11b" }), result({ id: "r11" })] });
    expect(nextMoment(before, two, T0, null)?.result.id).toBe("r12");
  });
});

describe("momentPhase", () => {
  it("roll until 4 s, bubble until 10 s, then done", () => {
    expect(momentPhase(moment, T0, false)).toBe("roll");
    expect(momentPhase(moment, T0 + ROLL_MS - 1, false)).toBe("roll");
    expect(momentPhase(moment, T0 + ROLL_MS, false)).toBe("bubble");
    expect(momentPhase(moment, T0 + MOMENT_MS - 1, false)).toBe("bubble");
    expect(momentPhase(moment, momentEnd(moment), false)).toBe("done");
  });
  it("reduced: the bubble from the start", () => {
    expect(momentPhase(moment, T0, true)).toBe("bubble");
  });
});

describe("digitsAt", () => {
  it("each digit rolls before its stop and shows the result after", () => {
    ROLL_STOPS_MS.forEach((stop, i) => {
      expect(digitsAt(moment, T0 + stop)[i]).toBe("472"[i]);
      expect(digitsAt(moment, T0 + stop + 500)[i]).toBe("472"[i]);
    });
    expect(digitsAt(moment, T0 + ROLL_MS)).toEqual(["4", "7", "2"]);
  });
  it("two viewers at the same server ms see identical digits at every 125 ms step", () => {
    for (let ms = 0; ms < MOMENT_MS; ms += 125)
      expect(digitsAt(moment, T0 + ms)).toEqual(digitsAt({ ...moment }, T0 + ms));
  });
  it("rollDigit changes at most once per 125 ms step", () => {
    expect(rollDigit("r12", 0, 1000)).toBe(rollDigit("r12", 0, 1124));
    expect(rollDigit("r12", 0, 1000)).not.toBe(rollDigit("r12", 0, 1125));
  });
});

describe("countUp", () => {
  it("eases out from -> to and ends exactly at to", () => {
    expect(countUp(100, 500, 0)).toBe(100);
    const half = countUp(100, 500, COUNT_MS / 2);
    expect(half).toBeGreaterThan(300);
    expect(Number.isInteger(half)).toBe(true);
    expect(countUp(100, 500, COUNT_MS)).toBe(500);
  });
  it("to <= from -> to at once", () => {
    expect(countUp(500, 100, 10)).toBe(100);
    expect(countUp(500, 500, 10)).toBe(500);
  });
});

describe("blinkWindowMs", () => {
  it("the last fifth under 25 minutes, else the last 5 minutes", () => {
    expect(blinkWindowMs(1)).toBe(12_000);
    expect(blinkWindowMs(9)).toBe(108_000);
    expect(blinkWindowMs(10)).toBe(120_000);
    expect(blinkWindowMs(24)).toBe(288_000);
    expect(blinkWindowMs(25)).toBe(300_000);
    expect(blinkWindowMs(240)).toBe(300_000);
  });
});

describe("moment at a 1-minute interval", () => {
  const one = (results: ResultDto[]) =>
    lotteryState({
      settings: { ...lotteryState().settings, intervalMinutes: 1, intervalHours: 0 },
      results,
    });
  const r13 = result({ id: "r13", drawNo: 13, settledAt: "2026-12-15T09:01:01Z" });
  it("the next draw's moment replaces the last one, which ended 50 s before", () => {
    const s12 = one([res]);
    const s13 = one([r13, res]);
    const T1 = T0 + 60_000;
    expect(momentPhase(moment, T0 + MOMENT_MS, false)).toBe("done");
    expect(nextMoment(s12, s13, T1, "r12")).toEqual({ result: r13, t0: T1 });
    expect(momentPhase({ result: r13, t0: T1 }, T1, false)).toBe("roll");
  });
  it("reduced motion shows the bubble at once and the countdown as a clock", () => {
    expect(momentPhase(moment, T0, true)).toBe("bubble");
  });
  it("the LED keeps its countdown format with 12 s left", () => {
    const state = one([]);
    const v = kioskView({
      state: { ...state, selling: draw({ drawAt: "2026-12-15T09:00:12Z" }) },
      serverMs: Date.parse("2026-12-15T09:00:00Z"),
      moment: null,
      reduced: false,
    });
    expect(v.led?.bottom).toBe("00:12");
  });
});

describe("lampsLit", () => {
  const base = {
    closed: false,
    rolling: false,
    blinkWindowMs: 300_000,
    serverMs: 5000,
    reduced: false,
  };
  it("slow blink, fast in the last 5 minutes", () => {
    const slow = (ms: number) => lampsLit({ ...base, remainingMs: 600_000, serverMs: ms });
    expect(slow(0)).not.toEqual(slow(1000));
    expect(slow(0)).toEqual(slow(999));
    const fast = (ms: number) => lampsLit({ ...base, remainingMs: 100_000, serverMs: ms });
    expect(fast(0)).not.toEqual(fast(250));
    expect(lampsLit({ ...base, remainingMs: 300_000, serverMs: 250 })).not.toEqual(
      lampsLit({ ...base, remainingMs: 300_000, serverMs: 0 }),
    );
    expect(lampsLit({ ...base, remainingMs: 300_001, serverMs: 250 })).toEqual(
      lampsLit({ ...base, remainingMs: 300_001, serverMs: 0 }),
    );
  });
  it("the fast blink starts exactly at the window, for a 1-minute and a 4-hour interval", () => {
    const fastAt = (w: number, remainingMs: number) =>
      lampsLit({ ...base, blinkWindowMs: w, remainingMs, serverMs: 250 }).join() !==
      lampsLit({ ...base, blinkWindowMs: w, remainingMs, serverMs: 0 }).join();
    expect(fastAt(blinkWindowMs(1), 12_000)).toBe(true);
    expect(fastAt(blinkWindowMs(1), 12_001)).toBe(false);
    expect(fastAt(blinkWindowMs(240), 300_000)).toBe(true);
    expect(fastAt(blinkWindowMs(240), 300_001)).toBe(false);
  });
  it("chases while rolling, dark when closed, steady when reduced", () => {
    const roll = (ms: number) =>
      lampsLit({ ...base, rolling: true, remainingMs: 0, serverMs: ms }).filter(Boolean);
    expect(roll(0)).toHaveLength(1);
    expect(lampsLit({ ...base, rolling: true, remainingMs: 0, serverMs: 0 })).not.toEqual(
      lampsLit({ ...base, rolling: true, remainingMs: 0, serverMs: 125 }),
    );
    expect(lampsLit({ ...base, closed: true, remainingMs: 1 })).toEqual([false, false, false]);
    expect(lampsLit({ ...base, reduced: true, remainingMs: 1 })).toEqual([true, true, true]);
    expect(lampsLit({ ...base, reduced: true, closed: true, remainingMs: 1 })).toEqual([
      false,
      false,
      false,
    ]);
  });
});

describe("kioskView", () => {
  // draw at 09:00, now 08:50 -> 10 minutes left, jackpot 1200
  const at = Date.parse("2026-12-15T08:50:00Z");
  const open = lotteryState({ selling: draw({ jackpot: 1250 }) });
  const view = (over: Partial<Parameters<typeof kioskView>[0]> = {}) =>
    kioskView({ state: open, serverMs: at, moment: null, reduced: false, ...over });

  it("open: jackpot above, countdown below, both on every tick (no alternation)", () => {
    for (const ms of [0, 3000, 6000])
      expect(view({ serverMs: at + ms }).led).toEqual({
        top: "1,250",
        bottom: countdownText(600_000 - ms),
      });
    expect(view().led?.bottom).toBe("10:00");
  });
  it("the closing draw leads over the selling one; a pending jackpot shows --- over the countdown", () => {
    const closing = draw({ id: "c", drawNo: 11, jackpot: 700, drawAt: "2026-12-15T08:51:00Z" });
    const s = lotteryState({ selling: draw(), closing });
    expect(view({ state: s, serverMs: at }).led).toEqual({ top: "700", bottom: "01:00" });
    const pend = lotteryState({ selling: draw({ jackpotPending: true }) });
    expect(view({ state: pend, serverMs: at }).led).toEqual({ top: "---", bottom: "10:00" });
  });
  it("switched off with a draw pending: jackpot (or ---) and countdown; closed: dark LED and lamps", () => {
    const off = lotteryState({ enabled: false });
    expect(view({ state: off, serverMs: at }).led).toEqual({ top: "1,200", bottom: "10:00" });
    expect(view({ state: off, serverMs: at + 3000 }).led?.bottom).toBe("09:57");
    const offPending = lotteryState({ enabled: false, selling: draw({ jackpotPending: true }) });
    expect(view({ state: offPending, serverMs: at }).led?.top).toBe("---");
    const closed = lotteryState({ enabled: false, selling: null, closing: null });
    const v = view({ state: closed });
    expect(v.led).toBeNull();
    expect(v.lamps).toEqual([false, false, false]);
  });
  it("during a moment: roll shows the result jackpot; no winner counts up; a winner resets", () => {
    const m = (winners: number) => ({
      result: { ...res, jackpot: 900, winningTicketCount: winners },
      t0: T0,
    });
    const state = lotteryState({ selling: draw({ jackpot: 1500 }) });
    const v = (mm: ReturnType<typeof m>, ms: number) =>
      kioskView({ state, serverMs: T0 + ms, moment: mm, reduced: false });
    expect(v(m(0), 1000).led).toEqual({ top: "900", bottom: "-:--:--" });
    expect(v(m(0), 1000).phase).toBe("roll");
    expect(v(m(0), ROLL_MS).led?.top).toBe("900");
    expect(v(m(0), ROLL_MS + COUNT_MS).led?.top).toBe("1,500");
    expect(v(m(0), ROLL_MS).led?.bottom).toBe("00:00");
    expect(v(m(2), ROLL_MS).led?.top).toBe("1,500");
    expect(v(m(2), ROLL_MS).bubble?.id).toBe("r12");
    expect(v(m(2), 1000).bubble).toBeNull();
    expect(v(m(2), 1000).digits).toHaveLength(3);
    expect(v(m(2), ROLL_MS).digits).toBeNull();
  });
  it("a moment without a head draw shows -:--:-- below", () => {
    const state = lotteryState({ selling: null, closing: null });
    const v = kioskView({
      state,
      serverMs: T0 + ROLL_MS,
      moment: { result: { ...res, winningTicketCount: 1 }, t0: T0 },
      reduced: false,
    });
    expect(v.led).toEqual({ top: "0", bottom: "-:--:--" });
  });
  it("reduced: jackpot over the UTC+7 draw time, no digits, bubble at once", () => {
    expect(view({ reduced: true, serverMs: 0 }).led).toEqual({ top: "1,250", bottom: "16:00" });
    expect(view({ reduced: true, serverMs: 3000 }).led).toEqual({ top: "1,250", bottom: "16:00" });
    const off = lotteryState({ enabled: false, selling: draw({ jackpotPending: true }) });
    expect(view({ state: off, reduced: true }).led).toEqual({ top: "---", bottom: "16:00" });
    const state = lotteryState({ selling: draw({ jackpot: 1500 }) });
    const v = kioskView({ state, serverMs: T0 + 100, moment, reduced: true });
    expect(v.digits).toBeNull();
    expect(v.bubble?.id).toBe("r12");
    expect(v.led).toEqual({ top: "1,500", bottom: "16:00" });
    expect(v.lamps).toEqual([true, true, true]);
  });
});

describe("kioskViewKey / kioskTicking", () => {
  const state = lotteryState();
  const at = Date.parse("2026-12-15T08:50:00Z");
  const key = (ms: number) =>
    kioskViewKey(kioskView({ state, serverMs: at + ms, moment: null, reduced: false }));
  it("equal inside one 125 ms step; differs when a lamp or face changes", () => {
    expect(key(10)).toBe(key(120));
    expect(key(10)).not.toBe(key(1010));
    const lines = (top: string, bottom: string) =>
      kioskViewKey({
        led: { top, bottom },
        lamps: [true],
        digits: null,
        phase: "idle",
        bubble: null,
      });
    expect(lines("1", "2")).not.toBe(lines("1", "3"));
    expect(lines("1", "2")).not.toBe(lines("2", "2"));
  });
  it("ticking is false when hidden, reduced, or closed with no moment", () => {
    const o = { hidden: false, reduced: false, closed: false, moment: false };
    expect(kioskTicking(o)).toBe(true);
    expect(kioskTicking({ ...o, hidden: true })).toBe(false);
    expect(kioskTicking({ ...o, reduced: true })).toBe(false);
    expect(kioskTicking({ ...o, closed: true })).toBe(false);
    expect(kioskTicking({ ...o, closed: true, moment: true })).toBe(true);
  });
});

describe("any_order result moment (D219)", () => {
  const any = result({ matchRule: "any_order", twoDigitPrize: 100, twoDigitTicketCount: 8 });
  const mo: KioskMoment = { t0: 1_000_000, result: any };
  it("reduced: the bubble is there at t0 with no rolling digits", () => {
    expect(momentPhase(mo, mo.t0, true)).toBe("bubble");
    expect(digitsAt(mo, mo.t0 + ROLL_MS)).toEqual(["4", "7", "2"]);
  });
  it("the digits stop one by one (x, then y, then z)", () => {
    expect(ROLL_STOPS_MS[0]).toBeLessThan(ROLL_STOPS_MS[1]);
    expect(ROLL_STOPS_MS[1]).toBeLessThan(ROLL_STOPS_MS[2]);
    expect(KIOSK_BUBBLE_CHARS).toBe(64);
  });
});
