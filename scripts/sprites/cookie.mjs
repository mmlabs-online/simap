// SIM-189: the 16x16 cookie icon (style guide section 3 palette) and its review sheet.
// Run `pnpm sprites:cookie` to write public/sprites/cookie.png and .cache/sprites/cookie-preview.png.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { drawText } from "./font.mjs";
import { encodePng } from "./png.mjs";
import { blit, create, fillRect, scaleNearest } from "./raster.mjs";

/** Light from the top-left: dough top/left, shade bottom/right. 1 px outline, 4 chips. */
export const COOKIE_ROWS = [
  "................",
  ".....OOOOOO.....",
  "...OODDDDDDOO...",
  "..ODDDDDDDDDDO..",
  ".ODDDCCDDDDDDDO.",
  ".ODDDDDDDDDDDSO.",
  ".ODDDDDDDDCCDSO.",
  ".ODDDDDDDDDDDSO.",
  ".ODDCDDDDDDDDSO.",
  ".ODDCDDDDDDDDSO.",
  ".ODDDDDDCCDDDSO.",
  ".ODDDDDDDDDSSSO.",
  "..ODSSSSSSSSSO..",
  "...OODSSSSSOO...",
  ".....OOOOOO.....",
  "................",
];

/** Only colours from the section 3 table (Wood furniture pair, Gingerbread chocolate, outline). */
export const COOKIE_LEGEND = {
  O: "#2a3140",
  D: "#c9a27a",
  S: "#a5805c",
  C: "#3a2a20",
};

/** SIM-200: pixel trophy for the Monthly ranking card. Light top-left, shade bottom-right, 1 px outline. */
export const TROPHY_ROWS = [
  "................",
  "...OOOOOOOOOO...",
  ".OOGLLGGGGGSGOO.",
  ".O.OLLGGGGGSO.O.",
  ".O.OLGGGGGGSO.O.",
  ".OOGLGGGGGGSGOO.",
  "...OLGGGGGGSO...",
  "....OLGGGGSO....",
  ".....OLGGSO.....",
  "......OGSO......",
  "......OGSO......",
  "....OOGGSSOO....",
  "...OLGGGGGGSO...",
  "...OSSSSSSSSO...",
  "...OOOOOOOOOO...",
  "................",
];

/** Only colours from the section 3 table (Gold 2027 pair, Wood shade, outline). */
export const TROPHY_LEGEND = {
  O: "#2a3140",
  G: "#d4b46a",
  L: "#e3cc8f",
  S: "#a5805c",
};

export function buildTrophy() {
  const img = create(16, 16);
  TROPHY_ROWS.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch !== ".") fillRect(img, x, y, 1, 1, TROPHY_LEGEND[/** @type {"O"} */ (ch)]);
    });
  });
  return img;
}

const LIGHT = "#eef1f5";
const DARK = "#202a3a";

export function buildCookie() {
  const img = create(16, 16);
  COOKIE_ROWS.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch !== ".") fillRect(img, x, y, 1, 1, COOKIE_LEGEND[/** @type {"O"} */ (ch)]);
    });
  });
  return img;
}

/** Review sheet: 1x, 2x, 4x and icon plus label (1x, 2x) on a light and a dark background. */
export function buildPreview() {
  const cookie = buildCookie();
  const PW = 140;
  const PH = 136;
  const sheet = create(PW * 2, PH);
  [
    [LIGHT, DARK],
    [DARK, LIGHT],
  ].forEach(([bg, fg], p) => {
    const ox = p * PW;
    fillRect(sheet, ox, 0, PW, PH, bg);
    blit(sheet, cookie, ox + 6, 6);
    blit(sheet, scaleNearest(cookie, 2), ox + 28, 6);
    blit(sheet, scaleNearest(cookie, 4), ox + 68, 6);
    const label = (/** @type {string} */ s, /** @type {number} */ n) => {
      const t = create(s.length * 4, 5);
      // The font has no space glyph: draw word by word, the space keeps its 4 px advance.
      let x = 0;
      for (const word of s.split(" ")) {
        drawText(t, x, 0, word, fg);
        x += (word.length + 1) * 4;
      }
      return scaleNearest(t, n);
    };
    blit(sheet, cookie, ox + 6, 76);
    blit(sheet, label("12 cookies", 1), ox + 26, 81);
    blit(sheet, scaleNearest(cookie, 2), ox + 6, 96);
    blit(sheet, label("1 cookie", 2), ox + 44, 107);
  });
  return sheet;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const png = resolve(root, "public/sprites/cookie.png");
  const trophy = resolve(root, "public/sprites/trophy.png");
  const preview = resolve(root, ".cache/sprites/cookie-preview.png");
  mkdirSync(dirname(png), { recursive: true });
  mkdirSync(dirname(preview), { recursive: true });
  writeFileSync(png, encodePng(buildCookie()));
  writeFileSync(trophy, encodePng(buildTrophy()));
  writeFileSync(preview, encodePng(buildPreview()));
  console.log(`sprites:cookie: ${png}, ${preview}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
