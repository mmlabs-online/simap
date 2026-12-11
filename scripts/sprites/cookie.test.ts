import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  COOKIE_LEGEND,
  COOKIE_ROWS,
  TROPHY_LEGEND,
  TROPHY_ROWS,
  buildCookie,
  buildPreview,
  buildTrophy,
} from "./cookie.mjs";
import { decodePng, encodePng } from "./png.mjs";

const hexAt = (img: { w: number; data: Uint8Array }, x: number, y: number) => {
  const i = (y * img.w + x) * 4;
  if (img.data[i + 3] === 0) return null;
  return "#" + [0, 1, 2].map((k) => img.data[i + k].toString(16).padStart(2, "0")).join("");
};

describe("cookie sprite", () => {
  const img = buildCookie();
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= 16 || y >= 16 ? null : hexAt(img, x, y);

  it("is 16x16 and uses only palette colours", () => {
    expect([img.w, img.h]).toEqual([16, 16]);
    const allowed = new Set(["#2a3140", "#c9a27a", "#a5805c", "#3a2a20"]);
    expect(new Set(Object.values(COOKIE_LEGEND))).toEqual(allowed);
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const c = at(x, y);
        if (c) expect(allowed.has(c)).toBe(true);
      }
    expect(at(0, 0)).toBeNull();
  });

  it("has a 1 px outline on the silhouette", () => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const c = at(x, y);
        if (!c) continue;
        const edge = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => at(x + dx, y + dy) === null);
        expect(c === "#2a3140", `pixel ${x},${y}`).toBe(edge);
      }
  });

  it("has two dough tones and 3 or 4 chips", () => {
    const flat = COOKIE_ROWS.join("");
    expect(flat).toContain("D");
    expect(flat).toContain("S");
    // Light top-left, shade bottom-right: mean shade position is right and below the mean dough position.
    const mean = (ch: string, axis: 0 | 1) => {
      const v: number[] = [];
      COOKIE_ROWS.forEach((r, y) => [...r].forEach((c, x) => c === ch && v.push(axis ? y : x)));
      return v.reduce((a, b) => a + b, 0) / v.length;
    };
    expect(mean("S", 0)).toBeGreaterThan(mean("D", 0));
    expect(mean("S", 1)).toBeGreaterThan(mean("D", 1));
    const seen = new Set<string>();
    let blobs = 0;
    const walk = (x: number, y: number) => {
      if (
        x < 0 ||
        y < 0 ||
        x >= 16 ||
        y >= 16 ||
        COOKIE_ROWS[y][x] !== "C" ||
        seen.has(`${x},${y}`)
      )
        return;
      seen.add(`${x},${y}`);
      (walk(x + 1, y), walk(x - 1, y), walk(x, y + 1), walk(x, y - 1));
    };
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++)
        if (COOKIE_ROWS[y][x] === "C" && !seen.has(`${x},${y}`)) (blobs++, walk(x, y));
    expect(blobs).toBeGreaterThanOrEqual(3);
    expect(blobs).toBeLessThanOrEqual(4);
  });

  it("is deterministic", () => {
    expect(encodePng(buildCookie()).equals(encodePng(buildCookie()))).toBe(true);
  });

  it("committed cookie.png matches the generator", () => {
    const committed = readFileSync(resolve(__dirname, "../../public/sprites/cookie.png"));
    expect(committed.equals(encodePng(buildCookie()))).toBe(true);
    expect(decodePng(committed).w).toBe(16);
  });

  it("preview shows 1x 2x 4x on light and dark", () => {
    const p = buildPreview();
    expect([p.w, p.h]).toEqual([280, 136]);
    for (const [ox, n, x0, y0] of [
      [0, 1, 6, 6],
      [0, 2, 28, 6],
      [0, 4, 68, 6],
      [140, 4, 68, 6],
    ]) {
      for (let y = 0; y < 16 * n; y++)
        for (let x = 0; x < 16 * n; x++) {
          const want = hexAt(img, Math.floor(x / n), Math.floor(y / n));
          if (want) expect(hexAt(p, ox + x0 + x, y0 + y)).toBe(want);
        }
    }
    expect(hexAt(p, 0, 0)).toBe("#eef1f5");
    expect(hexAt(p, 140, 0)).toBe("#202a3a");
  });
});

describe("trophy sprite", () => {
  const img = buildTrophy();
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= 16 || y >= 16 ? null : hexAt(img, x, y);

  it("is 16x16 with palette-only colours", () => {
    expect([img.w, img.h]).toEqual([16, 16]);
    expect(TROPHY_ROWS).toHaveLength(16);
    for (const r of TROPHY_ROWS) expect(r).toHaveLength(16);
    const allowed = new Set(["#2a3140", "#d4b46a", "#e3cc8f", "#a5805c"]);
    expect(new Set(Object.values(TROPHY_LEGEND))).toEqual(allowed);
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const c = at(x, y);
        if (c) expect(allowed.has(c)).toBe(true);
      }
  });

  it("has a 1 px outline on the silhouette", () => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const c = at(x, y);
        if (!c) continue;
        const edge = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => at(x + dx, y + dy) === null);
        expect(c === "#2a3140", `pixel ${x},${y}`).toBe(edge);
      }
  });

  it("is deterministic and the committed trophy.png matches the generator", () => {
    expect(encodePng(buildTrophy()).equals(encodePng(buildTrophy()))).toBe(true);
    const committed = readFileSync(resolve(__dirname, "../../public/sprites/trophy.png"));
    expect(committed.equals(encodePng(buildTrophy()))).toBe(true);
    expect(decodePng(committed).w).toBe(16);
  });
});
