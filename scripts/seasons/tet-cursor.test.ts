import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EFFECT_ATTR, EFFECT_ATTR_ON } from "@/lib/season";
import { decodePng, encodePng } from "../sprites/png.mjs";
import { HAND_HOTSPOT, HOTSPOT, ROOT, contactSheet, render } from "./tet-cursor.mjs";

const dir = join(ROOT, "public/seasons/tet");
const files = ["cursor.png", "cursor@2x.png", "pointer.png", "pointer@2x.png"].map((f) =>
  readFileSync(join(dir, f)),
);
const [png1, png2, pngH1, pngH2] = files;
const arrow1 = decodePng(png1);
const arrow2 = decodePng(png2);
const hand1 = decodePng(pngH1);
const hand2 = decodePng(pngH2);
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
const RED = ["d62a1f", "b3171f"];
const GOLD = ["e8b22e", "f6c445", "f08c1e"];
const neighbours = (img: Img, x: number, y: number) =>
  [-1, 0, 1].flatMap((j) => [-1, 0, 1].filter((i) => i || j).map((i) => [x + i, y + j] as const));
const cells = (img: Img, inRegion: (x: number, y: number) => boolean, colours: string[]) => {
  const out = new Set<string>();
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (inRegion(x, y) && opaque(img, x, y) && colours.includes(hex(img, x, y)))
        out.add(`${x},${y}`);
  return out;
};
/** Sizes of the 4-connected groups of a set of "x,y" cells. */
const groups = (set: Set<string>) => {
  const seen = new Set<string>();
  const sizes: number[] = [];
  for (const start of set) {
    if (seen.has(start)) continue;
    let n = 0;
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const [x, y] = stack.pop()!.split(",").map(Number);
      n++;
      for (const [i, j] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const key = `${x + i},${y + j}`;
        if (set.has(key) && !seen.has(key)) {
          seen.add(key);
          stack.push(key);
        }
      }
    }
    sizes.push(n);
  }
  return sizes;
};

describe("tet cursor art", () => {
  const pairs = [
    ["arrow", arrow1, arrow2],
    ["hand", hand1, hand2],
  ] as const;

  it("all four PNGs: 32x32 / 64x64, alpha only 0 or 255, at most 8 colours each", () => {
    expect([arrow1.w, arrow1.h, arrow2.w, arrow2.h]).toEqual([32, 32, 64, 64]);
    expect([hand1.w, hand1.h, hand2.w, hand2.h]).toEqual([32, 32, 64, 64]);
    for (const img of [arrow1, arrow2, hand1, hand2]) {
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

  it("each @2x is the nearest-neighbour 2x of its 1x", () => {
    for (const [, one, two] of pairs)
      for (let y = 0; y < 64; y++)
        for (let x = 0; x < 64; x++)
          expect(px(two, x, y)).toEqual(px(one, Math.floor(x / 2), Math.floor(y / 2)));
  });

  it("arrow hotspot (2,2) is opaque and the unique top-left-most opaque pixel; 2x (4,4) is opaque", () => {
    expect(HOTSPOT).toEqual({ x: 2, y: 2 });
    expect(opaque(arrow1, HOTSPOT.x, HOTSPOT.y)).toBe(true);
    let min = Infinity;
    let at: string[] = [];
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++)
        if (opaque(arrow1, x, y)) {
          if (x + y < min) [min, at] = [x + y, []];
          if (x + y === min) at.push(`${x},${y}`);
        }
    expect(min).toBe(HOTSPOT.x + HOTSPOT.y);
    expect(at).toEqual([`${HOTSPOT.x},${HOTSPOT.y}`]);
    expect(opaque(arrow2, HOTSPOT.x * 2, HOTSPOT.y * 2)).toBe(true);
  });

  it("hand hotspot is HAND_HOTSPOT (15,15), opaque, a core colour, and the opaque bounding box is centred on it within 1 px; 2x (30,30) is opaque", () => {
    expect(HAND_HOTSPOT).toEqual({ x: 15, y: 15 });
    expect(opaque(hand1, 15, 15)).toBe(true);
    expect(["fff6d6", "f6c445"]).toContain(hex(hand1, 15, 15));
    let [x0, y0, x1, y1] = [99, 99, -1, -1];
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++)
        if (opaque(hand1, x, y))
          [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    expect(Math.abs((x0 + x1) / 2 - 15)).toBeLessThanOrEqual(1);
    expect(Math.abs((y0 + y1) / 2 - 15)).toBeLessThanOrEqual(1);
    expect(opaque(hand2, 30, 30)).toBe(true);
  });

  it("outer ring (both cursors): every opaque pixel that touches transparency is the light halo colour; every halo pixel touches a dark outline pixel", () => {
    for (const img of [arrow1, hand1])
      for (let y = 0; y < 32; y++)
        for (let x = 0; x < 32; x++) {
          if (!opaque(img, x, y)) continue;
          const edge = neighbours(img, x, y).some(([i, j]) => !opaque(img, i, j));
          if (edge) expect(hex(img, x, y), `edge pixel ${x},${y}`).toBe(HALO);
          if (hex(img, x, y) === HALO)
            expect(
              neighbours(img, x, y).some(
                ([i, j]) => opaque(img, i, j) && hex(img, i, j) === OUTLINE,
              ),
              `halo pixel ${x},${y}`,
            ).toBe(true);
        }
  });

  it("arrow is firecrackers: a red tag with a gold ring top-left, then separate red crackers with gold caps", () => {
    const tag = (x: number, y: number) => x < 15 && y < 15;
    const rest = (x: number, y: number) => x >= 12 && y >= 12 && !tag(x, y);
    expect(cells(arrow1, tag, RED).size).toBeGreaterThan(25);
    expect(cells(arrow1, tag, ["e8b22e"]).size).toBeGreaterThan(12);
    const crackers = groups(cells(arrow1, rest, RED)).filter((n) => n >= 6);
    expect(crackers.length).toBeGreaterThanOrEqual(4);
    expect(cells(arrow1, rest, ["e8b22e"]).size).toBeGreaterThan(8);
  });

  it("hand is a firework burst: many gold-family pixels and at least 8 separate rays away from the centre", () => {
    expect(cells(hand1, () => true, GOLD).size).toBeGreaterThan(60);
    const far = (x: number, y: number) => Math.max(Math.abs(x - 15), Math.abs(y - 15)) >= 6;
    expect(groups(cells(hand1, far, GOLD)).length).toBeGreaterThanOrEqual(8);
  });

  it("no Christmas crimson in either image; the arrow differs from the Christmas cursor and from the hand", () => {
    for (const img of [arrow1, hand1])
      for (const c of ["c62839", "a6192e"]) expect(cells(img, () => true, [c]).size).toBe(0);
    expect(
      Buffer.compare(png1, readFileSync(join(ROOT, "public/seasons/christmas/cursor.png"))),
    ).not.toBe(0);
    expect(Buffer.compare(png1, pngH1)).not.toBe(0);
  });

  it("committed PNGs equal the generator output byte for byte", () => {
    const { arrow, hand } = render();
    const out = [arrow.x1, arrow.x2, hand.x1, hand.x2].map((img) => Buffer.from(encodePng(img)));
    out.forEach((buf, i) => expect(Buffer.compare(files[i], buf)).toBe(0));
  });

  it("contact sheet: white, dark and Tết red columns; both cursors; magenta hotspot frames in every column", () => {
    const decoded = decodePng(Buffer.from(encodePng(contactSheet())));
    expect(decoded.w).toBeGreaterThan(256 * 3);
    expect(hex(decoded, 0, 0)).toBe("ffffff");
    expect(hex(decoded, Math.floor(decoded.w / 2), 0)).toBe("1c1f26");
    expect(hex(decoded, decoded.w - 1, 0)).toBe("d62a1f");
    const third = Math.floor(decoded.w / 3);
    const count = (from: number, to: number, colours: string[]) => {
      let n = 0;
      for (let y = 0; y < decoded.h; y++)
        for (let x = from; x < to; x++) if (colours.includes(hex(decoded, x, y))) n++;
      return n;
    };
    for (let i = 0; i < 3; i++)
      expect(count(i * third, (i + 1) * third, ["ff00ff"])).toBeGreaterThan(0);
    expect(count(0, third, ["d62a1f"])).toBeGreaterThan(0);
    expect(count(0, third, ["f08c1e", "f6c445"])).toBeGreaterThan(0);
  });
});

describe("tet cursor css", () => {
  const media = "@media (hover: hover) and (pointer: fine) and (not (forced-colors: active))";
  const selector = `html[data-season="tet"][${EFFECT_ATTR["season-cursor"]}="${EFFECT_ATTR_ON}"]`;
  const flat = cursorCss.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")");

  it("css: html[data-season=tet][data-season-cursor=on] sets the firecrackers arrow inside @media (hover:hover) and (pointer:fine) and (not (forced-colors: active))", () => {
    expect(flat).toContain(media);
    expect(flat.indexOf(media)).toBeLessThan(flat.indexOf(selector));
    expect(flat).toContain(
      `${selector} { cursor: url("/seasons/tet/cursor.png") 2 2, auto; cursor: image-set(url("/seasons/tet/cursor.png") 1x, url("/seasons/tet/cursor@2x.png") 2x) 2 2, auto; }`,
    );
  });

  it("css: links take the firework hand in @layer base at HAND_HOTSPOT", () => {
    const hs = `${HAND_HOTSPOT.x} ${HAND_HOTSPOT.y}`;
    expect(flat).toContain(
      `:where(${selector}) :where(a:any-link) { cursor: url("/seasons/tet/pointer.png") ${hs}, auto; cursor: image-set(url("/seasons/tet/pointer.png") 1x, url("/seasons/tet/pointer@2x.png") 2x) ${hs}, auto; }`,
    );
    expect(flat.indexOf(`:where(a:any-link)`)).toBeLessThan(flat.indexOf("@layer utilities {"));
  });

  it("css selector is scoped to the tet season", () => {
    expect(selector).toBe('html[data-season="tet"][data-season-cursor="on"]');
    expect(cursorCss).toContain('[data-season-cursor="on"]');
    for (const m of cursorCss.matchAll(/\[data-season-cursor="on"\]/g))
      expect(cursorCss.slice(0, m.index).endsWith('[data-season="tet"]')).toBe(true);
  });

  it("css: url() fallback precedes image-set in every rule; all end `, auto`; arrow urls use HOTSPOT, hand urls use HAND_HOTSPOT; 6 url declarations", () => {
    const arrowHs = `${HOTSPOT.x} ${HOTSPOT.y}`;
    const handHs = `${HAND_HOTSPOT.x} ${HAND_HOTSPOT.y}`;
    const decls = [...flat.matchAll(/cursor: ([^;]+);/g)]
      .map((m) => m[1])
      .filter((v) => v.includes("url("));
    expect(decls).toHaveLength(6);
    decls.forEach((v, i) => {
      expect(v).toMatch(/, auto$/);
      expect(v.startsWith("image-set(")).toBe(i % 2 === 1);
      if (v.includes("cursor.png") || v.includes("cursor@2x.png"))
        expect(v).toContain(`) ${arrowHs}, auto`);
      if (v.includes("pointer.png") || v.includes("pointer@2x.png"))
        expect(v).toContain(`) ${handHs}, auto`);
      expect(v.includes("cursor.png") && v.includes("pointer.png")).toBe(false);
    });
    expect(decls.filter((v) => v.includes("cursor.png"))).toHaveLength(2);
    expect(decls.filter((v) => v.includes("pointer.png"))).toHaveLength(4);
  });

  it("css: arrow and reset rules are in @layer base so Tailwind cursor-* utilities win; only the cursor-pointer override is in @layer utilities", () => {
    expect(cursorCss.startsWith("@layer base {")).toBe(true);
    expect(css.slice(0, layerAt)).not.toMatch(/cursor\s*:/);
    expect(css.match(/@layer \w+ \{/g)).toHaveLength(2);
    expect(utilAt).toBeGreaterThan(0);
  });

  it("css: the hand becomes the firework: links (base) and Tailwind cursor-pointer / enabled:cursor-pointer (utilities, specificity 0,1,0 / 0,2,0 so disabled:cursor-* variants still win)", () => {
    const util = cursorCss
      .slice(utilAt)
      .replace(/\s+/g, " ")
      .replace(/\( /g, "(")
      .replace(/ \)/g, ")");
    expect(util).toContain(media);
    expect(util).toContain(
      ':where(html[data-season="tet"][data-season-cursor="on"]) .cursor-pointer, :where(html[data-season="tet"][data-season-cursor="on"]) .enabled\\:cursor-pointer:enabled { cursor: url("/seasons/tet/pointer.png")',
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

  it("css: arrow-by-default controls (button, select, summary, checkbox/radio/range/button-type inputs) inherit the firecrackers arrow via :where(...) { cursor: inherit }", () => {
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
    expect(base.slice(open).match(/cursor:/g)).toHaveLength(6);
    expect(base).not.toMatch(/role=|cursor-/);
    for (const m of base.slice(open).matchAll(/([^{}]+)\{ cursor:/g)) {
      expect(m[1].trim()).toMatch(
        /^(html\[data-season="tet"\]\[data-season-cursor="on"\]|:where\(html\[data-season="tet"\]\[data-season-cursor="on"\]\) :where\(a:any-link\)|:where\(html\[data-season="tet"\]\[data-season-cursor="on"\]\) :where\()/,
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
