import { describe, expect, it } from "vitest";
import { KIOSK_BOARD, KIOSK_FACE, KIOSK_LAMPS, KIOSK_LED } from "@/lib/sprites/kiosk";
import {
  boardPixels,
  compactJackpot,
  countdownText,
  facePixels,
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

describe("countdownText", () => {
  it.each([
    [65_000, "1:05"],
    [400, "0:01"],
    [0, "0:00"],
    [-10, "0:00"],
    [3_599_500, "1h00"],
    [14_340_000, "3h59"],
    [86_400_000, "24h00"],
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
  it("glyphs are 3 wide (':' and '.' 1 wide) with a 1 px gap and 5 rows", () => {
    expect(textPixels("0").w).toBe(3);
    expect(textPixels(":").w).toBe(1);
    expect(textPixels("1.2").w).toBe(3 + 1 + 1 + 1 + 3);
    expect(Math.max(...textPixels("8").on.map((p) => p.y))).toBe(4);
  });
  it("the widest faces fit the LED window", () => {
    for (const t of ["99.9M", "23h59", "24h00", "16:00", "0:00", "--:--"])
      expect(textPixels(t).w, t).toBeLessThanOrEqual(KIOSK_LED.w - 2);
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
    expect(rest).toHaveLength(KIOSK_LAMPS.length * 4);
  });
  it("the text is centred in the LED window and every colour is a palette colour", () => {
    const px = facePixels({ led: "1.2K", lamps });
    const lit = px.filter((p) => p.colour === LED_COLOURS.text && inRect(p, KIOSK_LED));
    const t = textPixels("1.2K");
    expect(lit.length).toBeGreaterThanOrEqual(t.on.length);
    const xs = lit.map((p) => p.x);
    expect(Math.min(...xs) - KIOSK_LED.x).toBe(Math.floor((KIOSK_LED.w - t.w) / 2));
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
  it("draws three 2x digits inside the board", () => {
    const px = boardPixels(["4", "7", "2"]);
    expect(px.length).toBeGreaterThan(0);
    expect(px.every((p) => inRect(p, { x: 0, y: 0, w: KIOSK_BOARD.w, h: KIOSK_BOARD.h }))).toBe(
      true,
    );
  });
});
