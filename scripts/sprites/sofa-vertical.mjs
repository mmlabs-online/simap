// Vertical sofa frames (Ming, 2026-12-17): the existing `sofa` (a 16 px pack sprite drawn at 2x, seat facing south,
// 2 x 1 tiles) turned on its side for a 1 x 2 footprint. `sofa.e` has the backrest on the west and the seat open to the
// east; `sofa.w` is its mirror. Same two blues and dark base as `sofa`, drawn on a 16 px grid and scaled 2x, so the set
// reads as one. Run `node scripts/sprites/sofa-vertical.mjs [--export]`: writes a review sheet (with `sofa` beside
// them) to .cache/sprites/sofa-vertical-preview.png, and with --export the PNGs to assets/art/export/sofa.{e,w}.png.
// Registered in keys.json and packed (SIM-252): run `pnpm sprites:sofa-vertical --export`, then
// `pnpm sprites:pack --keep-atlas public/sprites`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decodePng, encodePng } from "./png.mjs";
import { blit, create, crop, fillRect, flipX, rgba, scaleNearest } from "./raster.mjs";

/** The colours of the committed `sofa` frame: Soft furniture light and dark, and the outline as the base shadow. */
export const SOFA_COLOURS = { a: "#7d98e3", b: "#4462b5", c: "#2a3140" };

/** `sofa.e` at 1x (16 x 32): backrest with tufting on the west, the seat with its cushion seam, arms at both ends. */
export const SOFA_E_ROWS = [
  ".....aaabbbb....",
  "....aaaaaaaab...",
  "....aaaaabbab...",
  "abbbaaaaaaaabbb.",
  "aaaabaaabbbbaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "aabababaaabaaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "aabababaaabaaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "abbbbbbaabbaaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "aabababaaabaaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "aabababaaabaaab.",
  "aaaaaabaaabaaab.",
  "aaaaaabaaabaaab.",
  "aaaabaaabbbbaab.",
  "abbbaaaaaaaabbb.",
  "bbbbbbbbbbbbbbb.",
  ".bbbcccccccbbb..",
];

/** One frame, scaled 2x like the pack sprites. @param {string[]} rows */
function frame(rows) {
  const h = rows.length;
  const w = rows[0].length;
  const img = create(w, h);
  rows.forEach((r, y) =>
    [...r].forEach((ch, x) => {
      if (ch === ".") return;
      const hex = SOFA_COLOURS[/** @type {"a"|"b"|"c"} */ (ch)];
      if (!hex) throw new Error(`no colour for '${ch}'`);
      img.data.set(rgba(hex), (y * w + x) * 4);
    }),
  );
  return scaleNearest(img, 2);
}

export const SOFA_VERTICAL_KEYS = {
  "sofa.e": () => frame(SOFA_E_ROWS),
  "sofa.w": () => flipX(frame(SOFA_E_ROWS)),
};

/** A review sheet on the wood floor: `sofa.e`, the committed `sofa`, `sofa.w`, with 32 px tile lines, at 6x. */
export function previewSheet(root) {
  const atlas = decodePng(readFileSync(resolve(root, "public/sprites/office.png")));
  const m = JSON.parse(readFileSync(resolve(root, "public/sprites/office.json"), "utf8"));
  const f = m.frames.sofa;
  const out = create(170, 80);
  fillRect(out, 0, 0, 170, 80, "#eadfca");
  for (let x = 0; x < 170; x += 32) fillRect(out, x, 0, 1, 80, "#d8c9ae");
  for (let y = 8; y < 80; y += 32) fillRect(out, 0, y, 170, 1, "#d8c9ae");
  blit(out, SOFA_VERTICAL_KEYS["sofa.e"](), 32, 8);
  blit(out, crop(atlas, f.x, f.y, f.w, f.h), 64, 8 + 32 + f.anchor[1]);
  blit(out, SOFA_VERTICAL_KEYS["sofa.w"](), 128, 8);
  return scaleNearest(out, 6);
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const out = process.argv.includes("--out")
    ? resolve(process.argv[process.argv.indexOf("--out") + 1])
    : resolve(root, ".cache/sprites/sofa-vertical-preview.png");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodePng(previewSheet(root)));
  console.log(`sofa-vertical: preview ${out}`);
  if (process.argv.includes("--export")) {
    for (const [key, draw] of Object.entries(SOFA_VERTICAL_KEYS)) {
      writeFileSync(resolve(root, `assets/art/export/${key}.png`), encodePng(draw()));
      console.log(`sofa-vertical: ${key}.png`);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
