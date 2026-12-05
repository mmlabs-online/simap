// 3x5 bitmap font for template and contact-sheet labels: a-z, 0-9, "." and "-" (the characters of frame keys).
import { fillRect } from "./raster.mjs";

/** Rows of 3 columns, top to bottom, "#" = lit. */
const SRC = {
  a: "### #.# ### #.# #.#",
  b: "##. #.# ##. #.# ##.",
  c: "### #.. #.. #.. ###",
  d: "##. #.# #.# #.# ##.",
  e: "### #.. ##. #.. ###",
  f: "### #.. ##. #.. #..",
  g: "### #.. #.# #.# ###",
  h: "#.# #.# ### #.# #.#",
  i: "### .#. .#. .#. ###",
  j: "..# ..# ..# #.# ###",
  k: "#.# #.# ##. #.# #.#",
  l: "#.. #.. #.. #.. ###",
  m: "#.# ### ### #.# #.#",
  n: "##. #.# #.# #.# #.#",
  o: "### #.# #.# #.# ###",
  p: "### #.# ### #.. #..",
  q: "### #.# #.# ### ..#",
  r: "### #.# ##. #.# #.#",
  s: "### #.. ### ..# ###",
  t: "### .#. .#. .#. .#.",
  u: "#.# #.# #.# #.# ###",
  v: "#.# #.# #.# #.# .#.",
  w: "#.# #.# ### ### #.#",
  x: "#.# #.# .#. #.# #.#",
  y: "#.# #.# ### ..# ###",
  z: "### ..# .#. #.. ###",
  0: "### #.# #.# #.# ###",
  1: ".#. ##. .#. .#. ###",
  2: "### ..# ### #.. ###",
  3: "### ..# ### ..# ###",
  4: "#.# #.# ### ..# ..#",
  5: "### #.. ### ..# ###",
  6: "### #.. ### #.# ###",
  7: "### ..# ..# ..# ..#",
  8: "### #.# ### #.# ###",
  9: "### #.# ### ..# ###",
  ".": "... ... ... ... .#.",
  "-": "... ... ### ... ...",
};

/** char -> 5 strings of 3 chars. */
export const GLYPHS = /** @type {Record<string, string[]>} */ (
  Object.fromEntries(Object.entries(SRC).map(([c, rows]) => [c, rows.split(" ")]))
);

/** Advance of one character: 3 px glyph + 1 px gap. */
export const ADVANCE = 4;

/** @param {string} s */
export const textWidth = (s) => s.length * ADVANCE - 1;

/** Draws `s` with its top-left corner at (x, y); throws on a character without a glyph. @param {import("./raster.mjs").Img} img @param {number} x @param {number} y @param {string} s @param {string} hex */
export function drawText(img, x, y, s, hex) {
  [...s].forEach((ch, n) => {
    const g = GLYPHS[ch];
    if (!g) throw new Error(`font: no glyph for "${ch}"`);
    g.forEach((row, j) => {
      for (let i = 0; i < 3; i++) {
        if (row[i] === "#") fillRect(img, x + n * ADVANCE + i, y + j, 1, 1, hex);
      }
    });
  });
}
