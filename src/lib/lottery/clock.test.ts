import { describe, expect, it } from "vitest";
import {
  clockFrom,
  countdownCue,
  drawTimeLabel,
  formatCountdown,
  msUntil,
  serverNowMs,
} from "./clock";

const NOW = "2026-12-15T09:00:00.000Z";

describe("clock", () => {
  it("clockFrom adds half the round trip, clamps it to 2 s, rejects an unparseable serverNow", () => {
    const t = Date.parse(NOW);
    expect(clockFrom({ serverNow: NOW, sentAtPerf: 100, receivedAtPerf: 300 })).toEqual({
      serverMs: t + 100,
      atPerf: 300,
    });
    expect(clockFrom({ serverNow: NOW, sentAtPerf: 0, receivedAtPerf: 10_000 })?.serverMs).toBe(
      t + 1000,
    );
    expect(clockFrom({ serverNow: NOW, sentAtPerf: 500, receivedAtPerf: 100 })?.serverMs).toBe(t);
    expect(clockFrom({ serverNow: "nope", sentAtPerf: 0, receivedAtPerf: 1 })).toBeNull();
  });

  it("serverNowMs advances with perf time, not the wall clock", () => {
    const c = { serverMs: 1_000_000, atPerf: 50 };
    expect(serverNowMs(c, 50)).toBe(1_000_000);
    expect(serverNowMs(c, 1050)).toBe(1_001_000);
  });

  it("msUntil is negative after the target", () => {
    const c = { serverMs: Date.parse(NOW), atPerf: 0 };
    expect(msUntil("2026-12-15T09:00:10.000Z", c, 0)).toBe(10_000);
    expect(msUntil("2026-12-15T09:00:10.000Z", c, 15_000)).toBe(-5000);
  });

  it('formatCountdown: 3725000 → "1:02:05", 65000 → "01:05", 400 → "00:01" (ceil), ≤ 0 → null', () => {
    expect(formatCountdown(3_725_000)).toBe("1:02:05");
    expect(formatCountdown(65_000)).toBe("01:05");
    expect(formatCountdown(400)).toBe("00:01");
    expect(formatCountdown(0)).toBeNull();
    expect(formatCountdown(-5)).toBeNull();
    expect(formatCountdown(Number.NaN)).toBeNull();
  });

  it("countdownCue fires once when crossing 5 min and 1 min, never on a later tick, never on the first reading", () => {
    expect(countdownCue(null, 100_000, 240)).toBeNull();
    expect(countdownCue(301_000, 299_000, 240)).toBe("5min");
    expect(countdownCue(299_000, 298_000, 240)).toBeNull();
    expect(countdownCue(61_000, 59_000, 240)).toBe("1min");
    expect(countdownCue(59_000, 58_000, 240)).toBeNull();
    expect(countdownCue(400_000, 30_000, 240)).toBe("1min");
  });
  it("countdownCue per interval: 5 min only over 10 minutes, 1 min only from 10 minutes", () => {
    const both = (i: number) => [
      countdownCue(301_000, 299_000, i),
      countdownCue(61_000, 59_000, i),
    ];
    expect(both(1)).toEqual([null, null]);
    expect(both(9)).toEqual([null, null]);
    expect(both(10)).toEqual([null, "1min"]);
    expect(both(11)).toEqual(["5min", "1min"]);
    expect(both(240)).toEqual(["5min", "1min"]);
  });

  it('drawTimeLabel: same UTC+7 day "16:00"; other day "15 Dec, 16:00"; across UTC+7 midnight (17:30Z is the next day)', () => {
    const noon = Date.parse("2026-12-15T05:00:00Z");
    expect(drawTimeLabel("2026-12-15T09:00:00Z", noon)).toBe("16:00");
    expect(drawTimeLabel("2026-12-15T09:00:00Z", Date.parse("2026-12-16T05:00:00Z"))).toBe(
      "15 Dec, 16:00",
    );
    expect(drawTimeLabel("2026-12-15T17:30:00Z", noon)).toBe("16 Dec, 00:30");
    expect(drawTimeLabel("junk", noon)).toBe("junk");
  });
});
