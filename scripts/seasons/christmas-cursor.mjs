// Christmas season cursor art (SIM-144, SHL-06, D138): an original 32 x 32 red arrow with a gold rim and a gold bow
// tied at its lower right (Ming 2026-12-07, replaces the stocking), drawn as character rows below (one character per
// pixel). No third-party art, no generator. Run `node scripts/seasons/christmas-cursor.mjs` to write
// public/seasons/christmas/cursor.png and cursor@2x.png (64 x 64, nearest-neighbour 2x); add `--contact` to write the
// review sheet .cache/seasons/christmas-cursor-contact.png.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodePng } from "../sprites/png.mjs";
import { create, fillRect, blit, rgba, scaleNearest } from "../sprites/raster.mjs";

/** @typedef {import("../sprites/raster.mjs").Img} Img */

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** The arrow tip pixel, in 32 px coordinates (OQ-132). The 64 px art uses twice this. */
export const HOTSPOT = { x: 2, y: 2 };

/** o outline, r red body, R red shade, y gold (rim and bow), Y gold shade, l gold highlight, h light halo, . transparent. */
export const PALETTE = {
  o: "#3b1219",
  r: "#c62839",
  R: "#a6192e",
  y: "#e8b22e",
  Y: "#b07a12",
  l: "#fbe08a",
  h: "#ffffff",
};

export const ROWS = [
  "................................",
  "................................",
  "..hhh...........................",
  "..hohh..........................",
  "..hoohh.........................",
  "..hoyohh........................",
  "..hoyyohh.......................",
  "..hoyRyohh......................",
  "..hoyrRyohh.....................",
  "..hoyrrRyohh....................",
  "..hoyrrrRyohh...................",
  "..hoyrrrrRyohh..................",
  "..hoyrrrrrRyohh.................",
  "..hoyrrrrrrRyohhhhh...hhhhh.....",
  "..hoyrrrrrrrRyoooohh.hhooohh....",
  "..hoyrrrrrrrrRoyyyohhhoyyyoh....",
  "..hoyrrrrrrrRRoylyyohoyylyoh....",
  "..hoyrrrRrrRyyoyyllyoyllyyoh....",
  "..hoyrrRyRRyoooyyyYoyoYyyyoh....",
  "..hoyrRyoyyohhoyyYoyyyoYyyoh....",
  "..hoyRyohoyyohoyYYoyYyoYYyoh....",
  "..hoyyohhoyyohhooooyyyoooohh....",
  "..hoyohhhhoyyohhhoyoYoyohhh.....",
  "..hoohh..hoyyohhoyyooooyyoh.....",
  "..hohh...hhoyyohoyYohhoYyohh....",
  "..hhh.....hoyyooyyohhhhoyyoh....",
  "..........hhoyooyohh..hhoyoh....",
  "...........hoohoohh....hhooh....",
  "...........hhhhhhh......hhhh....",
  "................................",
  "................................",
  "................................",
];

/** @returns {{ x1: Img, x2: Img }} */
export function render() {
  const x1 = create(32, 32);
  ROWS.forEach((row, y) => {
    for (let x = 0; x < 32; x++) {
      const hex = PALETTE[/** @type {keyof typeof PALETTE} */ (row[x])];
      if (hex) x1.data.set(rgba(hex), (y * 32 + x) * 4);
    }
  });
  return { x1, x2: scaleNearest(x1, 2) };
}

const SHEET_BACKGROUNDS = ["#ffffff", "#1c1f26", "#c62839"];

/** Review sheet for Ming: the art at 32 and 64 px, x4 nearest-neighbour, over a white, a dark and a red page, hotspot framed in magenta. @returns {Img} */
export function contactSheet() {
  const { x1, x2 } = render();
  const pad = 8;
  const cellW = x2.w * 4 + pad * 2;
  const cellH = x1.h * 4 + x2.h * 4 + pad * 3;
  const sheet = create(cellW * SHEET_BACKGROUNDS.length, cellH);
  SHEET_BACKGROUNDS.forEach((bg, i) => {
    const ox = i * cellW;
    fillRect(sheet, ox, 0, cellW, cellH, bg);
    const big1 = scaleNearest(x1, 4);
    const big2 = scaleNearest(x2, 4);
    const y1 = pad;
    const y2 = pad * 2 + big1.h;
    blit(sheet, big1, ox + pad, y1);
    blit(sheet, big2, ox + pad, y2);
    frame(sheet, ox + pad + HOTSPOT.x * 4, y1 + HOTSPOT.y * 4, 4);
    frame(sheet, ox + pad + HOTSPOT.x * 2 * 4, y2 + HOTSPOT.y * 2 * 4, 4);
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
  const { x1, x2 } = render();
  const dir = join(ROOT, "public/seasons/christmas");
  write(join(dir, "cursor.png"), x1);
  write(join(dir, "cursor@2x.png"), x2);
  if (process.argv.includes("--contact")) {
    write(join(ROOT, ".cache/seasons/christmas-cursor-contact.png"), contactSheet());
  }
}
