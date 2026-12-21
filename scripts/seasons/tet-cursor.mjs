// Tết season cursor art (SIM-257, SHL-07, D138, D232): two original 32 x 32 cursors drawn as character rows below (one
// character per pixel), made for simap following Ming's idea only (no copy of the reference image, no third-party art,
// no generator): the arrow is a string of red firecrackers hanging from a red hexagonal tag (the tag's top-left corner
// is the tip, hotspot 2 2), the hand is a gold firework burst (hotspot at its centre, 15 15). Run
// `node scripts/seasons/tet-cursor.mjs` to write public/seasons/tet/cursor.png and cursor@2x.png (arrow) and
// pointer.png and pointer@2x.png (hand), the @2x files being 64 x 64 nearest-neighbour 2x; add `--contact` to write the
// review sheet .cache/seasons/tet-cursor-contact.png (OQ-339).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodePng } from "../sprites/png.mjs";
import { create, fillRect, blit, rgba, scaleNearest } from "../sprites/raster.mjs";

/** @typedef {import("../sprites/raster.mjs").Img} Img */

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** The arrow tip pixel (the tag's top-left corner), in 32 px coordinates (OQ-132). The 64 px art uses twice this. */
export const HOTSPOT = { x: 2, y: 2 };
/** The hand hotspot: the centre of the firework burst, in 32 px coordinates. The 64 px art uses twice this. */
export const HAND_HOTSPOT = { x: 15, y: 15 };

/** Arrow: o outline, r red (Tết workspace-primary), R red shade (workspace-action), y gold, h light halo, . transparent. */
export const ARROW_PALETTE = {
  o: "#3b1219",
  r: "#d62a1f",
  R: "#b3171f",
  y: "#e8b22e",
  h: "#ffffff",
};

/** Hand: o outline, w hot core, p light gold, y gold, f orange, r red ray tips, h light halo, . transparent. */
export const HAND_PALETTE = {
  o: "#3b1219",
  w: "#fff6d6",
  p: "#f6c445",
  y: "#e8b22e",
  f: "#f08c1e",
  r: "#d62a1f",
  h: "#ffffff",
};

export const ARROW_ROWS = [
  "................................",
  ".....hhhhhh.....................",
  "..hhhhoooohh....................",
  "..hoooyyyyohh...................",
  "..hoyyyrrryohh..................",
  ".hhoyrrrrrryohh.................",
  ".hoyyrrrrrrryoh.................",
  ".hoyrrrrrrrryoh.................",
  ".hoyrrrrrrrRyoh..hhhh...........",
  ".hoyrrrrrrRyyoh.hhoohh..........",
  ".hhoyrrrrRRyohhhhoyyoh..........",
  "..hhoyrrRyyyohhhorrohh..........",
  "...hhoyyyyoohohorrRoh...........",
  "....hhoooohhoyorrRohh.hhhh......",
  ".....hhhhhhhhoyrRohh.hhoohh.....",
  "..........hhoryyohh.hhoyyoh.....",
  ".........hhorrRoyohhhorrohh.....",
  "........hhorrRohoyohorrRoh......",
  "........hoyrRohhhoyorrRohh.hhhh.",
  "........hoyoohh.hhoyrRohh.hhoohh",
  "........hhohhh.hhoryyohh.hhoyyoh",
  ".........hhh..hhorrRoyohhhorrohh",
  ".............hhorrRohoyohorrRoh.",
  ".............hoyrRohhhoyorrRohh.",
  ".............hoyoohh.hhoyrRohh..",
  ".............hhohhh.hhoryyohh...",
  "..............hhh..hhorrRohh....",
  "..................hhorrRohh.....",
  "..................hoyrRohh......",
  "..................hoyoohh.......",
  "..................hhohhh........",
  "...................hhh..........",
];

export const HAND_ROWS = [
  "................................",
  "..............hhh...............",
  ".............hhohh..............",
  ".........hhh.horoh.hhh..........",
  ".....hhhhhohhhofohhhohhhhh......",
  "....hhohhofohhofohhofohhohh.....",
  "....horohhoohhofohhoohhoroh.....",
  "....hhofohoyohoyohoyohofohh.....",
  "....hhhofohoohoyohoohofohhh.....",
  "...hhohhoyooyoyyyoyooyohhohh....",
  "...hofoohoyyoopppooyyohoofoh....",
  "...hhooyoooppopppoppoooyoohh....",
  "....hhhooyoopppppppooyoohhh.....",
  "..hhhhhhhoooopppppoooohhhhhhh...",
  ".hhooooooyppppwwwppppyoooooohh..",
  ".horfffyyyppppwwwppppyyyfffroh..",
  ".hhooooooyppppwwwppppyoooooohh..",
  "..hhhhhhhoooopppppoooohhhhhhh...",
  "....hhhooyoopppppppooyoohhh.....",
  "...hhooyoooppopppoppoooyoohh....",
  "...hofoohoyyoopppooyyohoofoh....",
  "...hhohhoyooyoyyyoyooyohhohh....",
  "....hhhofohoohoyohoohofohhh.....",
  "....hhofohoyohoyohoyohofohh.....",
  "....horohhoohhofohhoohhoroh.....",
  "....hhohhofohhofohhofohhohh.....",
  ".....hhhhhohhhofohhhohhhhh......",
  ".........hhh.horoh.hhh..........",
  ".............hhohh..............",
  "..............hhh...............",
  "................................",
  "................................",
];

/** @param {string[]} rows @param {Record<string, string>} palette @returns {Img} */
function rowsToImg(rows, palette) {
  const img = create(32, 32);
  rows.forEach((row, y) => {
    for (let x = 0; x < 32; x++) {
      const hex = palette[row[x]];
      if (hex) img.data.set(rgba(hex), (y * 32 + x) * 4);
    }
  });
  return img;
}

/** @returns {{ arrow: { x1: Img, x2: Img }, hand: { x1: Img, x2: Img } }} */
export function render() {
  const arrow = rowsToImg(ARROW_ROWS, ARROW_PALETTE);
  const hand = rowsToImg(HAND_ROWS, HAND_PALETTE);
  return {
    arrow: { x1: arrow, x2: scaleNearest(arrow, 2) },
    hand: { x1: hand, x2: scaleNearest(hand, 2) },
  };
}

const SHEET_BACKGROUNDS = ["#ffffff", "#1c1f26", "#d62a1f"];

/**
 * Review sheet for Ming: per background (white, dark, Tết red) row 1 the arrow and the hand at 32 px x4, row 2 both at 64 px
 * x4 (nearest-neighbour), each hotspot framed in magenta, row 3 real-size cells (arrow 1x, 2x, hand 1x, 2x at 1:1).
 * @returns {Img}
 */
export function contactSheet() {
  const { arrow, hand } = render();
  const pad = 8;
  const half = 32 * 4 * 2;
  const cellW = half * 2 + pad * 3;
  const rowH = [128, 256, 64];
  const cellH = rowH.reduce((n, h) => n + h, 0) + pad * (rowH.length + 1);
  const sheet = create(cellW * SHEET_BACKGROUNDS.length, cellH);
  SHEET_BACKGROUNDS.forEach((bg, i) => {
    const ox = i * cellW;
    fillRect(sheet, ox, 0, cellW, cellH, bg);
    const y1 = pad;
    const y2 = y1 + 128 + pad;
    const y3 = y2 + 256 + pad;
    const cursors = [
      { art: arrow, hs: HOTSPOT, x: ox + pad },
      { art: hand, hs: HAND_HOTSPOT, x: ox + pad * 2 + half },
    ];
    for (const { art, hs, x } of cursors) {
      blit(sheet, scaleNearest(art.x1, 4), x, y1);
      blit(sheet, scaleNearest(art.x2, 4), x, y2);
      frame(sheet, x + hs.x * 4, y1 + hs.y * 4, 4);
      frame(sheet, x + hs.x * 2 * 4, y2 + hs.y * 2 * 4, 4);
    }
    let rx = ox + pad;
    for (const img of [arrow.x1, arrow.x2, hand.x1, hand.x2]) {
      blit(sheet, img, rx, y3);
      rx += img.w + pad;
    }
  });
  return sheet;
}

/** 1 px magenta frame around the s x s block at (x, y). @param {Img} img */
function frame(img, x, y, s) {
  fillRect(img, x - 1, y - 1, s + 2, 1, "#ff00ff");
  fillRect(img, x - 1, y + s, s + 2, 1, "#ff00ff");
  fillRect(img, x - 1, y, 1, s, "#ff00ff");
  fillRect(img, x + s, y, 1, s, "#ff00ff");
}

function write(path, img) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, encodePng(img));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { arrow, hand } = render();
  const dir = join(ROOT, "public/seasons/tet");
  write(join(dir, "cursor.png"), arrow.x1);
  write(join(dir, "cursor@2x.png"), arrow.x2);
  write(join(dir, "pointer.png"), hand.x1);
  write(join(dir, "pointer@2x.png"), hand.x2);
  if (process.argv.includes("--contact")) {
    write(join(ROOT, ".cache/seasons/tet-cursor-contact.png"), contactSheet());
  }
}
