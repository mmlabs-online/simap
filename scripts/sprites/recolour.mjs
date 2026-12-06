// Recolour of pack art (Imersa, 2dPig) to the style guide section 3 palette (VIS-04, GAME-004). Pure functions,
// Node built-ins only. The table lives in assets/art/recolour-map.json; the pack step and `pnpm sprites:recolour`
// both apply it, so they give the same pixels.
import { drawText, textWidth } from "./font.mjs";
import { listColours } from "./palette.mjs";
import { blit, create, crop, fillRect, scaleNearest } from "./raster.mjs";

/** @typedef {import("./raster.mjs").Img} Img */
/** @typedef {Record<string, string>} Section */
/** @typedef {{ _doc?: unknown, overrides?: Record<string, Section> } & Record<string, unknown>} Table */

/** Style guide section 3, role -> colours (hard-coded; recolour.test.ts guards the parity with simap-style2.hex). */
export const SECTION3 = {
  outline: ["#2a3140"],
  carpet: ["#d9dee5", "#d2d8e0", "#c6cdd7"],
  lavender: ["#d3cdea", "#cbc4e5", "#bcb3db"],
  woodFloor: ["#eadfca", "#d8c9ae"],
  wallTop: ["#8b95a7", "#a2acbc"],
  wallFace: ["#eef1f5", "#dfe3ea", "#98a1b0"],
  glass: ["#bfe3f5", "#eaf7ff", "#7d8896"],
  deskTop: ["#f6f5f2", "#ffffff"],
  deskFront: ["#d8d3ca", "#c3bdb2", "#8c95a3"],
  chair: ["#2f8f8a", "#236e6b", "#4fb3ac", "#3a4250"],
  screen: ["#262b33", "#3b7dd4", "#6aa3ee", "#d6e8ff"],
  pc: ["#353b45", "#4a515d", "#5ee08f", "#38bdf8"],
  lightDevice: ["#b9c0ca", "#9aa2ad"],
  keyboard: ["#e3e6ea", "#c6ccd4"],
  plant: ["#4ea56b", "#337a4d", "#7cc893", "#f2efe9", "#d6d1c6"],
  cabinet: ["#bcc4ce", "#9ea7b2", "#eef1f4"],
  woodFurniture: ["#c9a27a", "#a5805c"],
  soft: ["#5a7bd6", "#4462b5", "#7d98e3"],
  table: ["#ead9c0", "#cdb995"],
  accent: ["#e86a5a", "#f2c14e"],
  floorMint: ["#d3ebdf", "#c8e3d6", "#b4d5c5"],
  floorSky: ["#d2e3f3", "#c6daee", "#b1c9e2"],
  floorSand: ["#efe4cb", "#e7dabd", "#d7c7a4"],
  floorPeach: ["#f4dbd1", "#eccfc3", "#dfbaab"],
  floorGrey: ["#e5e4e1", "#dbd9d5", "#c9c6c0"],
  floorXmasPlaid: ["#d9837a", "#c96f66", "#7fae86", "#f3e6d0", "#5f9068"],
  floorXmasSnow: ["#eef3f8", "#c9d9ea", "#d8e4f0"],
  floorXmasCandycane: ["#e58a80", "#f6efe6", "#9cc4a2"],
  floorXmasPine: ["#b7d6b4", "#a6c9a3"],
  floorNewyearNight: ["#3e4f78", "#c6d0e6", "#fff3c4"],
  floorNewyearConfetti: ["#f7efd9"],
  floorNewyearGold2027: ["#f1dfae", "#e3cc8f", "#fff6d8", "#d4b46a"],
  floorXmasHolly: ["#faf6ee", "#8fa98a", "#7fa0a8", "#647f62", "#5f8088", "#d64a52", "#a8343c"],
  floorWinterFrost: ["#f4f6f8", "#a9c2d4", "#7b9bb2", "#c9d3db"],
  floorXmasGingerbread: [
    "#fbf7f0",
    "#a86d36",
    "#e9ecef",
    "#c98a4b",
    "#3a2a20",
    "#e8b8a0",
    "#fffaf2",
  ],
  floorXmasGingerbreadHouse: ["#b98450", "#d29a62"],
  state: ["#14b8a6", "#f59e0b", "#ef4444"],
};

/** The soft contact shadow colour (section 3, "Shadow", drawn at partial alpha). */
export const SHADOW = "#202a3a";

/** Allowed colours of recoloured furniture: section 3 without the State overlay row, plus the shadow. */
export const FURNITURE_PALETTE = new Set([
  ...Object.entries(SECTION3)
    .filter(([role]) => role !== "state")
    .flatMap(([, v]) => v),
  SHADOW,
]);

/** Sprite-map sources that are recoloured. */
export const RECOLOUR_SOURCES = ["imersa-office", "2dpig-office"];

/** The colour map for one sprite: the source's section merged with the key's overrides; null for a source with no section. @param {Table} table @param {string} source @param {string} key @returns {Section | null} */
export function tableFor(table, source, key) {
  const section = Object.hasOwn(table, source) && source !== "overrides" ? table[source] : null;
  if (!section || typeof section !== "object") return null;
  const over = table.overrides && Object.hasOwn(table.overrides, key) ? table.overrides[key] : {};
  return { .../** @type {Section} */ (section), ...over };
}

/** @param {number} n */
const h2 = (n) => n.toString(16).padStart(2, "0");

/**
 * Maps the RGB of every visible pixel through `table`, keeping alpha. Alpha 0 is skipped. A colour that is in
 * FURNITURE_PALETTE and not in the table passes through; any other colour is reported and nothing is changed.
 * @param {Img} img @param {Section} table @returns {{ img: Img, unmapped: string[] }}
 */
export function recolourImg(img, table) {
  const out = { w: img.w, h: img.h, data: new Uint8Array(img.data) };
  /** @type {Set<string>} */
  const unmapped = new Set();
  for (let p = 0; p < out.data.length; p += 4) {
    if (out.data[p + 3] === 0) continue;
    const hex = `#${h2(out.data[p])}${h2(out.data[p + 1])}${h2(out.data[p + 2])}`;
    const to = Object.hasOwn(table, hex) ? table[hex] : undefined;
    if (to) {
      out.data[p] = parseInt(to.slice(1, 3), 16);
      out.data[p + 1] = parseInt(to.slice(3, 5), 16);
      out.data[p + 2] = parseInt(to.slice(5, 7), 16);
    } else if (!FURNITURE_PALETTE.has(hex)) unmapped.add(hex);
  }
  if (unmapped.size > 0)
    return {
      img: { w: img.w, h: img.h, data: new Uint8Array(img.data) },
      unmapped: [...unmapped].sort(),
    };
  return { img: out, unmapped: [] };
}

/** Colours of the visible pixels in `rect` that are not in FURNITURE_PALETTE, with pixel counts. @param {Img} img @param {[number, number, number, number]} [rect] @returns {{ hex: string, count: number }[]} */
export function offPalette(img, rect) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const c of listColours(img, rect)) {
    if (!FURNITURE_PALETTE.has(c.hex)) counts.set(c.hex, (counts.get(c.hex) ?? 0) + c.count);
  }
  return [...counts]
    .map(([hex, count]) => ({ hex, count }))
    .sort((a, b) => b.count - a.count || (a.hex < b.hex ? -1 : 1));
}

/** @param {string} hex @returns {[number, number, number]} OKLab */
function oklab(hex) {
  const lin = (/** @type {number} */ v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = lin(parseInt(hex.slice(1, 3), 16));
  const g = lin(parseInt(hex.slice(3, 5), 16));
  const b = lin(parseInt(hex.slice(5, 7), 16));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Draft table: each colour -> the OKLab-nearest FURNITURE_PALETTE colour. A generator only; the committed table is curated by role. @param {string[]} colours @returns {Section} */
export function suggestTable(colours) {
  const pal = [...FURNITURE_PALETTE].map((hex) => ({ hex, lab: oklab(hex) }));
  /** @type {Section} */
  const out = {};
  for (const c of colours) {
    const a = oklab(c);
    let best = pal[0];
    let bestD = Infinity;
    for (const p of pal) {
      const d = (a[0] - p.lab[0]) ** 2 + (a[1] - p.lab[1]) ** 2 + (a[2] - p.lab[2]) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    out[c] = best.hex;
  }
  return out;
}

const BACKGROUND = "#dcdcdc";
const TEXT = "#202020";
const GAP = 6;
const MAX_WIDTH = 1800;

/**
 * Review sheet: for every key a label with the frame before and after at 2x, grouped by key prefix (first two
 * segments), on a grey background. Items flow left to right and wrap; each group starts a new row.
 * @param {Img} before @param {Img} after @param {{ frames: Record<string, { x: number, y: number, w: number, h: number }> }} manifest @param {string[]} keys
 */
export function beforeAfterSheet(before, after, manifest, keys) {
  /** @type {Map<string, string[]>} */
  const groups = new Map();
  for (const key of keys) {
    const g = key.split(".").slice(0, 2).join(".");
    groups.set(g, [...(groups.get(g) ?? []), key]);
  }
  /** @type {{ key: string, x: number, y: number, w: number, h: number, f: { x: number, y: number, w: number, h: number } }[]} */
  const cells = [];
  let y = GAP;
  let width = 0;
  for (const list of groups.values()) {
    let x = GAP;
    let rowH = 0;
    for (const key of list) {
      const f = manifest.frames[key];
      const w = Math.max(f.w * 4 + GAP, textWidth(key));
      const h = 8 + f.h * 2;
      if (x > GAP && x + w > MAX_WIDTH) {
        y += rowH + GAP;
        x = GAP;
        rowH = 0;
      }
      cells.push({ key, x, y, w, h, f });
      x += w + GAP;
      rowH = Math.max(rowH, h);
      width = Math.max(width, x);
    }
    y += rowH + GAP * 2;
  }
  const sheet = create(Math.max(width, 1), Math.max(y, 1));
  fillRect(sheet, 0, 0, sheet.w, sheet.h, BACKGROUND);
  for (const c of cells) {
    drawText(sheet, c.x, c.y, c.key, TEXT);
    const { x, y: fy, w, h } = c.f;
    blit(sheet, scaleNearest(crop(before, x, fy, w, h), 2), c.x, c.y + 8);
    blit(sheet, scaleNearest(crop(after, x, fy, w, h), 2), c.x + w * 2 + GAP, c.y + 8);
  }
  return sheet;
}
