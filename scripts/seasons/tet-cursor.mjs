// Tết season cursor art (SIM-257, SHL-07, D138, D229): an original 32 x 32 red arrow with a gold rim and a small yellow
// five-petal mai blossom where the Christmas arrow has its bow (OQ-333), drawn as character rows below (one character per
// pixel). No third-party art, no generator. Run `node scripts/seasons/tet-cursor.mjs` to write
// public/seasons/tet/cursor.png and cursor@2x.png (64 x 64, nearest-neighbour 2x); add `--contact` to write the review
// sheet .cache/seasons/tet-cursor-contact.png (OQ-339).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodePng } from "../sprites/png.mjs";
import { create, fillRect, blit, rgba, scaleNearest } from "../sprites/raster.mjs";
import { render as renderChristmas } from "./christmas-cursor.mjs";

/** @typedef {import("../sprites/raster.mjs").Img} Img */

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** The arrow tip pixel, in 32 px coordinates (OQ-132). The 64 px art uses twice this. */
export const HOTSPOT = { x: 2, y: 2 };

/**
 * o outline, r red body (Tết workspace-primary), R red shade (workspace-action), y gold rim, p mai petal, P petal shade,
 * c blossom centre, h light halo, . transparent.
 */
export const PALETTE = {
  o: "#3b1219",
  r: "#d62a1f",
  R: "#b3171f",
  y: "#e8b22e",
  p: "#f6c445",
  P: "#d9961a",
  c: "#b3501a",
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
  "..hoyrrrrrrRyoh....hhhhh........",
  "..hoyrrrrrrRyoh...hhooohh.......",
  "..hoyrrrrrRyohh...hoopooh.......",
  "..hoyrrrrRyohh.hhhhopppohhhh....",
  "..hoyrrrRyohh.hhooooPPPoooohh...",
  "..hoyrrRyoooh.hoopooooooopooh...",
  "..hoyrRyoyyohhhopppocccopppoh...",
  "..hoyRyohoyyohhoPPPocccoPPPoh...",
  "..hoyyohhoyyohhooooocccoooooh...",
  "..hoyohhhhoyyohhhhooooooohhhh...",
  "..hoohh..hoyyohhhoopooopooh.....",
  "..hohh...hhoyyohhopppopppoh.....",
  "..hhh.....hoyyohhoPPPoPPPoh.....",
  "..........hhoyohhoooooooooh.....",
  "...........hoohhhhhhhhhhhhh.....",
  "...........hhhh.................",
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

const SHEET_BACKGROUNDS = ["#ffffff", "#1c1f26", "#d62a1f"];

/**
 * Review sheet for Ming: per background (white, dark, Tết red) the art at 32 and 64 px x4 nearest-neighbour with the hotspot
 * framed in magenta, then the Christmas and Tết 32 px art side by side x4, then real-size cells (Tết 1x, 2x, Christmas
 * 1x, 2x at 1:1). @returns {Img}
 */
export function contactSheet() {
  const { x1, x2 } = render();
  const xmas = renderChristmas();
  const pad = 8;
  const cellW = x1.w * 4 * 2 + pad * 3;
  const rowH = [x1.h * 4, x2.h * 4, x1.h * 4, x2.h];
  const cellH = rowH.reduce((n, h) => n + h, 0) + pad * (rowH.length + 1);
  const sheet = create(cellW * SHEET_BACKGROUNDS.length, cellH);
  SHEET_BACKGROUNDS.forEach((bg, i) => {
    const ox = i * cellW;
    fillRect(sheet, ox, 0, cellW, cellH, bg);
    const big1 = scaleNearest(x1, 4);
    const big2 = scaleNearest(x2, 4);
    const y1 = pad;
    const y2 = y1 + big1.h + pad;
    const y3 = y2 + big2.h + pad;
    const y4 = y3 + big1.h + pad;
    blit(sheet, big1, ox + pad, y1);
    blit(sheet, big2, ox + pad, y2);
    frame(sheet, ox + pad + HOTSPOT.x * 4, y1 + HOTSPOT.y * 4, 4);
    frame(sheet, ox + pad + HOTSPOT.x * 2 * 4, y2 + HOTSPOT.y * 2 * 4, 4);
    blit(sheet, scaleNearest(xmas.x1, 4), ox + pad, y3);
    blit(sheet, big1, ox + pad * 2 + big1.w, y3);
    let rx = ox + pad;
    for (const img of [x1, x2, xmas.x1, xmas.x2]) {
      blit(sheet, img, rx, y4);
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
  const { x1, x2 } = render();
  const dir = join(ROOT, "public/seasons/tet");
  write(join(dir, "cursor.png"), x1);
  write(join(dir, "cursor@2x.png"), x2);
  if (process.argv.includes("--contact")) {
    write(join(ROOT, ".cache/seasons/tet-cursor-contact.png"), contactSheet());
  }
}
