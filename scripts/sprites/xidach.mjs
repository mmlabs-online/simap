// The xì dách table (GAM-13 *Fixture*, SIM-281): a half-round card table, 3 x 2 tiles (96 x 80, 16 px headroom), with
// the dealer's straight edge at the back, six betting spots along the curved front, a chip tray and a deck. Pixels are
// drawn by code; every colour is a style guide section 3 colour and the silhouette gets the 1 px outline `#2a3140`.
// The cards are not part of the sprite: they are vector cards, src/lib/xidach/card-art.ts.
// Run `pnpm sprites:xidach [--export] [--out <png>]`: writes a review sheet to .cache/sprites/xidach-preview.png, and
// with --export the PNG to assets/art/export/table.xidach.png.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodePng } from "./png.mjs";
import { blit, create, fillRect, outline, scaleNearest } from "./raster.mjs";

export const XIDACH_ART_KEY = "table.xidach";
export const OUTLINE = "#2a3140";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** Colours by role; all from the style guide section 3 table. */
export const C = {
  rim: "#c9a27a",
  rimLight: "#ead9c0",
  rimShade: "#a5805c",
  face: "#a86d36",
  faceDark: "#3a2a20",
  felt: "#4ea56b",
  feltShade: "#337a4d",
  feltLine: "#7cc893",
  spot: "#eef1f5",
  tray: "#3a4250",
  trayDark: "#262b33",
  red: "#e86a5a",
  redDark: "#a8343c",
  blue: "#5a7bd6",
  blueDark: "#4462b5",
  gold: "#f2c14e",
  goldDark: "#d4b46a",
  white: "#eef1f5",
};

/** @typedef {{w:number,h:number,data:Uint8Array}} Img */

// The table top: straight back edge at `BACK`, half an ellipse from `MID` down to the front.
const CX = 47.5;
const BACK = 22;
const MID = 26;
const RX = 46.5;
const RY = 40.4;
const RIM = 5;
const FACE = 6;

/** Is the pixel inside the table top shrunk by `inset` px? */
function inTop(/** @type {number} */ x, /** @type {number} */ y, inset = 0) {
  if (y < BACK + inset) return false;
  const dx = (x - CX) / (RX - inset);
  const dy = Math.max(0, y - MID) / (RY - inset);
  return dx * dx + dy * dy <= 1;
}

/** @returns {Img} */
export function drawXidachTable() {
  const img = create(96, 80);
  // Inclusive ranges, canvas px.
  const box = (
    /** @type {number} */ x0,
    /** @type {number} */ y0,
    /** @type {number} */ x1,
    /** @type {number} */ y1,
    /** @type {string} */ hex,
  ) => fillRect(img, x0, y0, x1 - x0 + 1, y1 - y0 + 1, hex);
  const dot = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ hex) =>
    box(x, y, x, y, hex);

  // Two short legs, behind the front face.
  for (const x of [22, 67]) {
    box(x, 56, x + 6, 78, C.rimShade);
    box(x, 56, x + 1, 78, C.rim);
    box(x - 1, 77, x + 7, 78, C.faceDark);
  }

  // The front face: the table top pushed down by `FACE` px.
  for (let x = 0; x < 96; x++) {
    let low = -1;
    for (let y = 0; y < 80; y++) if (inTop(x, y)) low = y;
    if (low < 0) continue;
    box(x, low + 1, x, low + FACE, C.face);
    dot(x, low + FACE, C.faceDark);
  }

  // Wooden rim, then the felt inside it with a shade line under the rim and on the dealer side.
  for (let y = 0; y < 80; y++) {
    for (let x = 0; x < 96; x++) {
      if (!inTop(x, y)) continue;
      let hex = C.rim;
      if (inTop(x, y, RIM))
        hex = inTop(x, y - 1, RIM) && inTop(x, y, RIM + 1) ? C.felt : C.feltShade;
      else if (inTop(x, y, RIM - 1)) hex = C.rimShade;
      else if (!inTop(x, y, 1) || y === BACK + 1) hex = C.rimLight;
      dot(x, y, hex);
    }
  }

  // The printed arc between the dealer and the betting spots.
  for (let a = 0; a <= 180; a++) {
    const t = (a * Math.PI) / 180;
    dot(Math.round(CX - 27 * Math.cos(t)), Math.round(31 + 14 * Math.sin(t)), C.feltLine);
  }

  // Six betting spots along the front curve: a round 7 x 6 ring each.
  const SPOT = ["..###..", ".#...#.", "#.....#", "#.....#", ".#...#.", "..###.."];
  for (const [x, y] of [
    [9, 35],
    [19, 46],
    [33, 52],
    [56, 52],
    [70, 46],
    [80, 35],
  ]) {
    SPOT.forEach((row, j) =>
      [...row].forEach((c, i) => {
        if (c === "#") dot(x + i, y + j, C.spot);
      }),
    );
  }

  // The dealer's chip tray with six stacks of chips standing in it.
  box(31, 24, 64, 33, C.tray);
  box(31, 33, 64, 33, C.trayDark);
  [
    [C.red, C.redDark],
    [C.blue, C.blueDark],
    [C.gold, C.goldDark],
    [C.red, C.redDark],
    [C.blue, C.blueDark],
    [C.gold, C.goldDark],
  ].forEach(([top, side], i) => {
    const x = 33 + i * 5 + (i > 2 ? 1 : 0);
    const y = i === 1 || i === 4 ? 19 : 21;
    box(x, y, x + 3, 31, side);
    for (let j = y + 2; j <= 31; j += 3) box(x, j, x + 3, j, C.white);
    box(x, y, x + 3, y + 1, top);
  });

  // A lying deck on the dealer's left: the card back on top of the white sides of the pile.
  box(70, 23, 79, 34, C.trayDark);
  box(71, 24, 78, 33, C.white);
  box(71, 24, 78, 30, C.blue);
  box(72, 25, 77, 29, C.white);
  box(73, 26, 76, 28, C.blue);
  box(74, 27, 75, 27, C.gold);
  box(71, 32, 78, 32, C.tray);

  outline(img, OUTLINE);
  return img;
}

/** The empty table at 4x and 1x on a wood floor with tile lines. */
export function previewSheet() {
  const table = drawXidachTable();
  const pad = 8;
  const scale = 4;
  const sheet = create(96 * scale + pad * 2, 80 * scale + 80 + pad * 3);
  fillRect(sheet, 0, 0, sheet.w, sheet.h, "#eadfca");
  for (const [z, x, y] of [
    [scale, pad, pad],
    [1, pad, pad * 2 + 80 * scale],
  ]) {
    // Tile lines of the 3 x 2 footprint, under the sprite.
    for (let t = 0; t <= 3; t++) fillRect(sheet, x + t * 32 * z, y + 16 * z, 1, 64 * z, "#d8c9ae");
    for (let t = 0; t <= 2; t++) fillRect(sheet, x, y + (16 + t * 32) * z, 96 * z, 1, "#d8c9ae");
    blit(sheet, scaleNearest(table, z), x, y);
  }
  return sheet;
}

function main() {
  const out = process.argv.includes("--out")
    ? resolve(process.argv[process.argv.indexOf("--out") + 1])
    : resolve(ROOT, ".cache/sprites/xidach-preview.png");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodePng(previewSheet()));
  console.log(`xidach: preview ${out}`);
  if (process.argv.includes("--export")) {
    writeFileSync(
      resolve(ROOT, `assets/art/export/${XIDACH_ART_KEY}.png`),
      encodePng(drawXidachTable()),
    );
    console.log(`xidach: ${XIDACH_ART_KEY}.png`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
