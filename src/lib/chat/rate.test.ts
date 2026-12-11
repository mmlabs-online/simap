import { describe, expect, it } from "vitest";
import { decideChatRate, decideImageRate } from "./rate";

const NOW = new Date("2026-12-01T05:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

describe("decideChatRate", () => {
  it("allows with no recent messages", () => {
    expect(decideChatRate([], NOW)).toEqual({ ok: true });
  });
  it("refuses a second message within 1 s, allows at exactly 1 s", () => {
    expect(decideChatRate([ago(999)], NOW)).toEqual({ ok: false, retryAfterS: 1 });
    expect(decideChatRate([ago(1000)], NOW)).toEqual({ ok: true });
  });
  it("allows 19 in the last minute, refuses 20 with retryAfterS from the oldest", () => {
    const nineteen = Array.from({ length: 19 }, (_, i) => ago(2000 + i * 1000));
    expect(decideChatRate(nineteen, NOW)).toEqual({ ok: true });
    const twenty = Array.from({ length: 20 }, (_, i) => ago(2000 + i * 1000));
    // oldest is 21 s old: 60 - 21 = 39 s
    expect(decideChatRate(twenty, NOW)).toEqual({ ok: false, retryAfterS: 39 });
  });
  it("a row exactly 60 s old does not count", () => {
    const rows = [ago(60_000), ...Array.from({ length: 19 }, (_, i) => ago(2000 + i * 1000))];
    expect(decideChatRate(rows, NOW)).toEqual({ ok: true });
  });
});

describe("decideImageRate", () => {
  const tenMin = 600_000;
  it("allows with none and with 9 in the window", () => {
    expect(decideImageRate([], NOW)).toEqual({ ok: true });
    const nine = Array.from({ length: 9 }, (_, i) => ago(1000 + i * 1000));
    expect(decideImageRate(nine, NOW)).toEqual({ ok: true });
  });
  it("refuses 10, retryAfterS until the oldest of the 10 leaves the window", () => {
    const ten = Array.from({ length: 10 }, (_, i) => ago(1000 + i * 1000));
    // oldest is 10 s old: 600 - 10 = 590 s
    expect(decideImageRate(ten, NOW)).toEqual({ ok: false, retryAfterS: 590 });
  });
  it("retryAfterS is at least 1", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ago(tenMin - 1 - i));
    expect(decideImageRate(rows, NOW)).toEqual({ ok: false, retryAfterS: 1 });
  });
  it("rows 10 min old or older are ignored", () => {
    const rows = [
      ago(tenMin),
      ago(tenMin + 5000),
      ...Array.from({ length: 8 }, (_, i) => ago(1000 + i)),
    ];
    expect(decideImageRate(rows, NOW)).toEqual({ ok: true });
  });
});
