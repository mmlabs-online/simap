import { describe, expect, it } from "vitest";
import { KIOSK_BOARD, KIOSK_FACE, KIOSK_LAMPS, KIOSK_LED } from "@/lib/sprites/kiosk";
import {
  boardPixels,
  compactJackpot,
  countdownText,
  facePixels,
  jackpotText,
  LED_COLOURS,
  textPixels,
  utc7Clock,
} from "./led";

const inRect = (p: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }) =>
  p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h;

describe("compactJackpot", () => {
  it.each([
    [0, "0"],
    [999, "999"],
    [1000, "1K"],
    [1250, "1.2K"],
    [1299, "1.2K"],
    [99_999, "99.9K"],
    [100_000, "100K"],
    [999_999, "999K"],
    [1_000_000, "1M"],
    [12_345_678, "12.3M"],
    [99_999_999, "99.9M"],
    [Number.NaN, "0"],
    [-5, "0"],
  ])("%s -> %s", (n, text) => {
    expect(compactJackpot(n)).toBe(text);
  });
});

describe("jackpotText", () => {
  it.each([
    [0, "0"],
    [999, "999"],
    [1000, "1,000"],
    [1250, "1,250"],
    [999_999, "999,999"],
    [1_000_000, "1M"],
    [1_234_567, "1.2M"],
    [99_999_999, "99.9M"],
    [Number.NaN, "0"],
    [-5, "0"],
  ])("%s -> %s", (n, text) => {
    expect(jackpotText(n)).toBe(text);
  });
});

describe("countdownText", () => {
  it.each([
    [3_600_000, "1:00:00"],
    [13_272_000, "3:41:12"],
    [86_400_000, "24:00:00"],
    [3_599_000, "59:59"],
    [309_000, "05:09"],
    [400, "00:01"],
    [0, "00:00"],
    [-10, "00:00"],
  ])("%s -> %s", (ms, text) => {
    expect(countdownText(ms)).toBe(text);
  });
});

describe("utc7Clock", () => {
  it("shows UTC+7 and crosses midnight", () => {
    expect(utc7Clock("2026-12-15T09:00:00Z")).toBe("16:00");
    expect(utc7Clock("2026-12-15T17:30:00Z")).toBe("00:30");
    expect(utc7Clock("nope")).toBe("--:--");
  });
});

describe("textPixels", () => {
  it("glyphs are 3 wide (':', '.' and ',' 1 wide) with a 1 px gap and 5 rows", () => {
    expect(textPixels("0").w).toBe(3);
    expect(textPixels(":").w).toBe(1);
    expect(textPixels("1.2").w).toBe(3 + 1 + 1 + 1 + 3);
    expect(Math.max(...textPixels("8").on.map((p) => p.y))).toBe(4);
  });
  it("scale 2: '8' is 6 x 10, ',' is lit on glyph rows 3-4 only", () => {
    const eight = textPixels("8", 2);
    expect(eight.w).toBe(6);
    expect(Math.max(...eight.on.map((p) => p.y))).toBe(9);
    const comma = textPixels(",", 2);
    expect(comma.w).toBe(2);
    expect([...new Set(comma.on.map((p) => p.y))].sort()).toEqual([6, 7, 8, 9]);
  });
  it("the widest LED lines fit the LED window at 2x", () => {
    const widths: Record<string, number> = {
      "24:00:00": 54,
      "999,999": 50,
      "99.9M": 34,
      "---": 22,
    };
    for (const [t, w] of Object.entries(widths)) expect(textPixels(t, 2).w, t).toBe(w);
    for (const t of ["24:00:00", "999,999", "99.9M", "---", "-:--:--", "00:00", "16:00"])
      expect(textPixels(t, 2).w, t).toBeLessThanOrEqual(KIOSK_LED.w);
  });
  it("throws on an unknown character", () => {
    expect(() => textPixels("x")).toThrow();
  });
});

describe("facePixels", () => {
  const lamps = [true, false, true];
  it("a dark face is the LED background only; lamp pixels stay inside the lamp rects", () => {
    const px = facePixels({ led: null, lamps });
    const led = px.filter((p) => inRect(p, KIOSK_LED));
    expect(led).toHaveLength(KIOSK_LED.w * KIOSK_LED.h);
    expect(led.every((p) => p.colour === LED_COLOURS.background)).toBe(true);
    const rest = px.filter((p) => !inRect(p, KIOSK_LED));
    expect(rest.every((p) => KIOSK_LAMPS.some((l) => inRect(p, l)))).toBe(true);
    expect(rest).toHaveLength(KIOSK_LAMPS.length * 8);
  });
  it("two lines are centred in the LED window, top at LED y+2, bottom at y+15, palette colours only", () => {
    const px = facePixels({ led: { top: "1,250", bottom: "3:41:12" }, lamps });
    const lit = px.filter((p) => p.colour === LED_COLOURS.text);
    expect(lit.every((p) => inRect(p, KIOSK_LED))).toBe(true);
    const top = lit.filter((p) => p.y < KIOSK_LED.y + 14);
    const bottom = lit.filter((p) => p.y >= KIOSK_LED.y + 14);
    const tw = textPixels("1,250", 2).w;
    const bw = textPixels("3:41:12", 2).w;
    expect(Math.min(...top.map((p) => p.x)) - KIOSK_LED.x).toBe(Math.floor((KIOSK_LED.w - tw) / 2));
    expect(Math.min(...bottom.map((p) => p.x)) - KIOSK_LED.x).toBe(
      Math.floor((KIOSK_LED.w - bw) / 2),
    );
    expect(Math.min(...top.map((p) => p.y))).toBe(KIOSK_LED.y + 2);
    expect(Math.min(...bottom.map((p) => p.y))).toBe(KIOSK_LED.y + 15);
    const allowed = new Set<string>([
      LED_COLOURS.background,
      LED_COLOURS.text,
      LED_COLOURS.lampOff,
      ...LED_COLOURS.lampOn,
    ]);
    expect(px.every((p) => allowed.has(p.colour))).toBe(true);
    expect(px.every((p) => inRect(p, KIOSK_FACE))).toBe(true);
  });
});

describe("boardPixels", () => {
  it("draws three 3x digits (9 x 15) centred inside the board", () => {
    const px = boardPixels(["4", "7", "2"]);
    expect(px.length).toBeGreaterThan(0);
    expect(px.every((p) => inRect(p, { x: 0, y: 0, w: KIOSK_BOARD.w, h: KIOSK_BOARD.h }))).toBe(
      true,
    );
    const xs = px.map((p) => p.x);
    const ys = px.map((p) => p.y);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...ys) - Math.min(...ys) + 1).toBe(15);
    expect(Math.min(...ys)).toBe(Math.floor((KIOSK_BOARD.h - 15) / 2));
  });
});
