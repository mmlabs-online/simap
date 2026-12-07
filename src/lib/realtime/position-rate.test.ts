import { describe, expect, it } from "vitest";
import { decideMoveRate } from "./position-rate";

const NOW = 1_000_000;

describe("decideMoveRate", () => {
  it("allows an empty history", () => {
    expect(decideMoveRate([], NOW)).toEqual({ ok: true });
  });
  it("allows 5 in a second and refuses the 6th", () => {
    const five = [0, 100, 200, 300, 400].map((d) => NOW - 500 + d);
    expect(decideMoveRate(five.slice(0, 4), NOW)).toEqual({ ok: true });
    const r = decideMoveRate(five, NOW);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.retryAfterS).toBeGreaterThanOrEqual(1);
  });
  it("rounds retryAfterS up", () => {
    const five = [NOW - 999, NOW - 900, NOW - 800, NOW - 700, NOW - 600];
    expect(decideMoveRate(five, NOW)).toEqual({ ok: false, retryAfterS: 1 });
  });
  it("blocks the 61st write within 10 s", () => {
    // 12 bursts of 5, 800 ms apart: none in the last second, 60 in the last 10 s
    const hist = Array.from(
      { length: 60 },
      (_, i) => NOW - 9900 + Math.floor(i / 5) * 800 + (i % 5),
    );
    expect(decideMoveRate(hist.slice(0, 59), NOW)).toEqual({ ok: true });
    const r = decideMoveRate(hist, NOW);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.retryAfterS).toBeGreaterThanOrEqual(1);
  });
  it("ignores entries older than 10 s and accepts unsorted input", () => {
    const old = Array.from({ length: 100 }, (_, i) => NOW - 10_000 - i);
    expect(decideMoveRate(old, NOW)).toEqual({ ok: true });
    expect(decideMoveRate([NOW - 100, NOW - 900, NOW - 300, NOW - 500, NOW - 700], NOW).ok).toBe(
      false,
    );
  });
});
