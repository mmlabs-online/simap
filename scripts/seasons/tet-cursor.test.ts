import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EFFECT_ATTR, EFFECT_ATTR_ON } from "@/lib/season";
import { decodePng, encodePng } from "../sprites/png.mjs";
import { HOTSPOT, ROOT, contactSheet, render } from "./tet-cursor.mjs";

const dir = join(ROOT, "public/seasons/tet");
const png1 = readFileSync(join(dir, "cursor.png"));
const png2 = readFileSync(join(dir, "cursor@2x.png"));
const x1 = decodePng(png1);
const x2 = decodePng(png2);
const css = readFileSync(join(ROOT, "src/styles/seasons/tet.css"), "utf8");
const layerAt = css.indexOf("@layer base {");
const cursorCss = css.slice(layerAt).replace(/\/\*[\s\S]*?\*\//g, "");
const utilAt = cursorCss.indexOf("@layer utilities {");

type Img = { w: number; h: number; data: Uint8Array };
const px = (img: Img, x: number, y: number) => {
  const i = (y * img.w + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]] as const;
};
const opaque = (img: Img, x: number, y: number) =>
  x >= 0 && y >= 0 && x < img.w && y < img.h && px(img, x, y)[3] === 255;
const hex = (img: Img, x: number, y: number) =>
  px(img, x, y)
    .slice(0, 3)
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
const HALO = "ffffff";
const OUTLINE = "3b1219";
const neighbours = (img: Img, x: number, y: number) =>
  [-1, 0, 1].flatMap((j) => [-1, 0, 1].filter((i) => i || j).map((i) => [x + i, y + j] as const));

describe("tet cursor art", () => {
  it("cursor.png is 32x32, cursor@2x.png is 64x64, alpha only 0 or 255, at most 8 colours", () => {
    expect([x1.w, x1.h, x2.w, x2.h]).toEqual([32, 32, 64, 64]);
    for (const img of [x1, x2]) {
      const colours = new Set<string>();
      for (let y = 0; y < img.h; y++)
        for (let x = 0; x < img.w; x++) {
          const a = px(img, x, y)[3];
          expect([0, 255]).toContain(a);
          if (a) colours.add(hex(img, x, y));
        }
      expect(colours.size).toBeLessThanOrEqual(8);
    }
  });

  it("cursor@2x.png is the nearest-neighbour 2x of cursor.png", () => {
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++)
        expect(px(x2, x, y)).toEqual(px(x1, Math.floor(x / 2), Math.floor(y / 2)));
  });

  it("hotspot (2,2) is in bounds, opaque, and the top-left-most opaque pixel of cursor.png", () => {
    expect(HOTSPOT).toEqual({ x: 2, y: 2 });
    expect(opaque(x1, HOTSPOT.x, HOTSPOT.y)).toBe(true);
    let min = Infinity;
    let at: string[] = [];
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++)
        if (opaque(x1, x, y)) {
          if (x + y < min) [min, at] = [x + y, []];
          if (x + y === min) at.push(`${x},${y}`);
        }
    expect(min).toBe(HOTSPOT.x + HOTSPOT.y);
    expect(at).toEqual([`${HOTSPOT.x},${HOTSPOT.y}`]);
  });

  it("2x hotspot (4,4) is opaque in cursor@2x.png", () => {
    expect(opaque(x2, HOTSPOT.x * 2, HOTSPOT.y * 2)).toBe(true);
  });

  it("outer ring: every opaque pixel that touches transparency is the light halo colour; every halo pixel touches a dark outline pixel", () => {
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) {
        if (!opaque(x1, x, y)) continue;
        const edge = neighbours(x1, x, y).some(([i, j]) => !opaque(x1, i, j));
        if (edge) expect(hex(x1, x, y), `edge pixel ${x},${y}`).toBe(HALO);
        if (hex(x1, x, y) === HALO)
          expect(
            neighbours(x1, x, y).some(([i, j]) => opaque(x1, i, j) && hex(x1, i, j) === OUTLINE),
            `halo pixel ${x},${y}`,
          ).toBe(true);
      }
  });

  it("art is a Tết arrow: red body left of x = 16 above y = 22, gold rim, no Christmas crimson, differs from the Christmas cursor", () => {
    const count = (left: number, top: number, right: number, bottom: number, colour: string) => {
      let n = 0;
      for (let y = top; y < bottom; y++)
        for (let x = left; x < right; x++) if (hex(x1, x, y) === colour) n++;
      return n;
    };
    expect(count(0, 0, 16, 22, "d62a1f") + count(0, 0, 16, 22, "b3171f")).toBeGreaterThan(45);
    for (let y = 5; y < 22; y++) expect(hex(x1, 4, y), `rim at 4,${y}`).toBe("e8b22e");
    for (const c of ["c62839", "a6192e"]) expect(count(0, 0, 32, 32, c)).toBe(0);
    expect(
      Buffer.compare(png1, readFileSync(join(ROOT, "public/seasons/christmas/cursor.png"))),
    ).not.toBe(0);
  });

  it("mai blossom in the bottom-right quadrant: yellow petals, a centre, five separate petals", () => {
    const inBlossom = (x: number, y: number) => x >= 16 && y >= 13;
    let yellow = 0;
    let centre = 0;
    const petal = new Set<string>();
    for (let y = 13; y < 32; y++)
      for (let x = 16; x < 32; x++) {
        const c = hex(x1, x, y);
        if (c === "f6c445" || c === "d9961a") yellow++;
        if (c === "b3501a") centre++;
        if (c === "f6c445") petal.add(`${x},${y}`);
      }
    expect(yellow).toBeGreaterThan(25);
    expect(centre).toBeGreaterThan(0);
    const seen = new Set<string>();
    let groups = 0;
    for (const start of petal) {
      if (seen.has(start)) continue;
      groups++;
      const stack = [start];
      seen.add(start);
      while (stack.length) {
        const [x, y] = stack.pop()!.split(",").map(Number);
        for (const [i, j] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const key = `${x + i},${y + j}`;
          if (inBlossom(x + i, y + j) && petal.has(key) && !seen.has(key)) {
            seen.add(key);
            stack.push(key);
          }
        }
      }
    }
    expect(groups).toBe(5);
  });

  it("committed PNGs equal the generator output byte for byte", () => {
    const { x1: a, x2: b } = render();
    expect(Buffer.compare(png1, Buffer.from(encodePng(a)))).toBe(0);
    expect(Buffer.compare(png2, Buffer.from(encodePng(b)))).toBe(0);
  });

  it("contact sheet: white, dark and Tết red columns, magenta hotspot frames, Christmas cursor beside", () => {
    const sheet = contactSheet();
    const decoded = decodePng(Buffer.from(encodePng(sheet)));
    expect(decoded.w).toBeGreaterThan(256 * 3);
    expect(hex(decoded, 0, 0)).toBe("ffffff");
    expect(hex(decoded, Math.floor(decoded.w / 2), 0)).toBe("1c1f26");
    expect(hex(decoded, decoded.w - 1, 0)).toBe("d62a1f");
    let magenta = 0;
    for (let y = 0; y < decoded.h; y++)
      for (let x = 0; x < decoded.w; x++) if (hex(decoded, x, y) === "ff00ff") magenta++;
    expect(magenta).toBeGreaterThan(0);
    let christmas = 0;
    let tet = 0;
    for (let y = 0; y < decoded.h; y++)
      for (let x = 0; x < Math.floor(decoded.w / 3); x++) {
        if (hex(decoded, x, y) === "c62839") christmas++;
        if (hex(decoded, x, y) === "d62a1f") tet++;
      }
    expect(christmas).toBeGreaterThan(0);
    expect(tet).toBeGreaterThan(0);
  });
});

describe("tet cursor css", () => {
  const media = "@media (hover: hover) and (pointer: fine) and (not (forced-colors: active))";
  const selector = `html[data-season="tet"][${EFFECT_ATTR["season-cursor"]}="${EFFECT_ATTR_ON}"]`;
  const flat = cursorCss.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")");

  it("css: html[data-season=tet][data-season-cursor=on] sets the season arrow inside @media (hover:hover) and (pointer:fine) and (not (forced-colors: active))", () => {
    expect(flat).toContain(media);
    expect(flat.indexOf(media)).toBeLessThan(flat.indexOf(selector));
    expect(flat).toMatch(
      /html\[data-season="tet"\]\[data-season-cursor="on"\], :where\(html\[data-season="tet"\]\[data-season-cursor="on"\]\) :where\(a:any-link\) \{ cursor: url\(/,
    );
  });

  it("css selector is scoped to the tet season", () => {
    expect(selector).toBe('html[data-season="tet"][data-season-cursor="on"]');
    expect(cursorCss).toContain('[data-season-cursor="on"]');
    for (const m of cursorCss.matchAll(/\[data-season-cursor="on"\]/g))
      expect(cursorCss.slice(0, m.index).endsWith('[data-season="tet"]')).toBe(true);
  });

  it("css: url() fallback declaration precedes the image-set declaration, both end with `, auto`, hotspot numbers equal HOTSPOT", () => {
    const hs = `${HOTSPOT.x} ${HOTSPOT.y}`;
    const url = flat.indexOf(`cursor: url("/seasons/tet/cursor.png") ${hs}, auto;`);
    const set = flat.indexOf(
      `cursor: image-set(url("/seasons/tet/cursor.png") 1x, url("/seasons/tet/cursor@2x.png") 2x) ${hs}, auto;`,
    );
    expect(url).toBeGreaterThan(-1);
    expect(set).toBeGreaterThan(url);
    // base (html + links) and utilities (cursor-pointer): two declarations each
    expect(flat.match(/cursor: [^;]*url\(/g)).toHaveLength(4);
    for (const m of flat.matchAll(/cursor: ([^;]+);/g)) {
      if (m[1].includes("url(")) expect(m[1]).toMatch(/, auto$/);
    }
  });

  it("css: arrow and reset rules are in @layer base so Tailwind cursor-* utilities win; only the hand override is in @layer utilities", () => {
    expect(cursorCss.startsWith("@layer base {")).toBe(true);
    expect(css.slice(0, layerAt)).not.toMatch(/cursor\s*:/);
    expect(css.match(/@layer \w+ \{/g)).toHaveLength(2);
    expect(utilAt).toBeGreaterThan(0);
  });

  it("css: the hand becomes the season arrow: links (base) and Tailwind cursor-pointer / enabled:cursor-pointer (utilities, specificity 0,1,0 / 0,2,0 so disabled:cursor-* variants still win)", () => {
    const util = cursorCss
      .slice(utilAt)
      .replace(/\s+/g, " ")
      .replace(/\( /g, "(")
      .replace(/ \)/g, ")");
    expect(util).toContain(media);
    expect(util).toContain(
      ':where(html[data-season="tet"][data-season-cursor="on"]) .cursor-pointer, :where(html[data-season="tet"][data-season-cursor="on"]) .enabled\\:cursor-pointer:enabled { cursor: url("/seasons/tet/cursor.png")',
    );
    expect(util).not.toMatch(/cursor-(not-allowed|wait|grab|grabbing|crosshair|text|move)/);
  });

  it("css: text-field reset uses :where (zero specificity) and cursor: text; covers input (text-like types), textarea, contenteditable", () => {
    const m = flat.match(
      /:where\(html\[[^\]]+\](?:\[[^\]]+\])?\) :where\(input:not\(([^)]*)\)[^{]*\{ cursor: text; \}/,
    );
    expect(m).not.toBeNull();
    expect(flat).toContain('textarea, [contenteditable]:not([contenteditable="false"])');
    for (const t of [
      "checkbox",
      "radio",
      "button",
      "submit",
      "reset",
      "range",
      "color",
      "file",
      "image",
    ])
      expect(m![1]).toContain(`[type="${t}"]`);
  });

  it("css: arrow-by-default controls (button, select, summary, checkbox/radio/range/button-type inputs) inherit the season arrow via :where(...) { cursor: inherit }", () => {
    const m = flat.match(
      /:where\(html\[[^\]]+\](?:\[[^\]]+\])?\) :where\(button, ([^{]*)\{ cursor: inherit; \}/,
    );
    expect(m).not.toBeNull();
    expect(m![1]).toContain("select, summary");
    for (const t of ["checkbox", "radio", "button", "submit", "reset", "range"])
      expect(m![1]).toContain(`input[type="${t}"]`);
  });

  it("css: no season cursor rule exists outside the media queries; base sets cursor only on html, links and :where resets", () => {
    expect(css.slice(0, layerAt)).not.toMatch(/cursor\s*:/);
    const base = flat.slice(0, flat.indexOf("@layer utilities {"));
    const open = base.indexOf(media) + media.length;
    expect(base.slice(open).match(/cursor:/g)).toHaveLength(4);
    expect(base).not.toMatch(/role=|cursor-/);
    for (const m of base.slice(open).matchAll(/([^{}]+)\{ cursor:/g)) {
      expect(m[1].trim()).toMatch(
        /^(html\[data-season="tet"\]\[data-season-cursor="on"\], :where\(html\[data-season="tet"\]\[data-season-cursor="on"\]\) :where\(a:any-link\)|:where\(html\[data-season="tet"\]\[data-season-cursor="on"\]\) :where\()/,
      );
    }
  });

  it("css: referenced image files exist under public/seasons/tet", () => {
    for (const m of cursorCss.matchAll(/url\("(\/seasons\/tet\/[^"]+)"\)/g))
      expect(() => readFileSync(join(ROOT, "public", m[1]))).not.toThrow();
  });

  it("tet.css cursor block mentions no other season", () => {
    expect(cursorCss).not.toContain("christmas");
  });
});
