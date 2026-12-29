// The xì dách table (GAM-13 *Fixture*, SIM-281): a half-round card table, 3 x 2 tiles (96 x 80, 16 px headroom), with
// the dealer's straight edge at the back, six betting spots along the curved front, a chip tray and a deck. Pixels are
// drawn by code; every colour is a style guide section 3 colour and the silhouette gets the 1 px outline `#2a3140`.
// The cards are not part of the sprite: they are vector cards, src/lib/xidach/card-art.ts.
// Run `pnpm sprites:xidach [--export] [--out <png>]`: writes a review sheet to .cache/sprites/xidach-preview.png, and
// with --export the PNG to assets/art/export/table.xidach.png.
// The 7 x 5 set of D269 (SIM-302.1) is drawn here too, in parts so that a sitter is in front of or behind each one: the
// wooden table with green felt (5 x 3 tiles), a chair seen from the front, each side and the back, and the backrest of
// the back view alone. `table.xidach.large` is the parts put together. Review sheet: .cache/sprites/xidach-large.png.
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

// The 7 x 5 set (SIM-302.1). Every part's canvas has 16 px of headroom above its footprint.

/** Its chairs as (column, row, facing) of the set: `XIDACH_CHAIRS` in src/lib/sprites/xidach.ts. */
const LARGE_CHAIRS = /** @type {const} */ ([
  [3, 0, "s"],
  [1, 0, "s"],
  [5, 0, "s"],
  [0, 2, "e"],
  [6, 2, "w"],
  [2, 4, "n"],
  [4, 4, "n"],
]);

/** Inclusive-range painting on one image. */
function pen(/** @type {Img} */ img) {
  return (
    /** @type {number} */ x0,
    /** @type {number} */ y0,
    /** @type {number} */ x1,
    /** @type {number} */ y1,
    /** @type {string} */ hex,
  ) => fillRect(img, x0, y0, x1 - x0 + 1, y1 - y0 + 1, hex);
}

/** Is (x, y) inside the rectangle x0..x1 by y0..y1 with corners of radius `r`? */
function inRound(
  /** @type {number} */ x,
  /** @type {number} */ y,
  /** @type {[number, number, number, number]} */ [x0, y0, x1, y1],
  /** @type {number} */ r,
) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const dx = Math.max(x0 + r - x, 0, x - (x1 - r));
  const dy = Math.max(y0 + r - y, 0, y - (y1 - r));
  return dx * dx + dy * dy <= r * r + 1;
}

/** A piece of wood lit from the top left: a light top and left edge, a shaded right and bottom edge. */
function plank(
  /** @type {ReturnType<typeof pen>} */ box,
  /** @type {number} */ x0,
  /** @type {number} */ y0,
  /** @type {number} */ x1,
  /** @type {number} */ y1,
) {
  box(x0, y0, x1, y1, C.rimShade);
  box(x0, y0, x1, y0, C.rim);
  box(x0, y0, x0, y1, C.rim);
  box(x1, y0, x1, y1, C.face);
  box(x0, y1, x1, y1, C.face);
}

/**
 * The table top: a wooden rim round a large green felt, an apron and four legs below. The felt reaches 6 px from each
 * side and holds every hand (src/lib/xidach/table-art.ts); the deck and the chips lie where no hand does.
 * @returns {Img}
 */
export function drawXidachLargeTop() {
  const img = create(160, 112);
  const box = pen(img);
  const dot = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ hex) =>
    box(x, y, x, y, hex);
  /** @type {[number, number, number, number]} */
  const TOP = [1, 17, 158, 101];

  for (const x of [6, 147]) {
    box(x, 96, x + 6, 110, C.face);
    box(x, 96, x + 1, 110, C.rimShade);
    box(x, 109, x + 6, 110, C.faceDark);
  }
  // The apron: the table top pushed down by 6 px.
  for (let x = 0; x < 160; x++) {
    let low = -1;
    for (let y = 0; y < 112; y++) if (inRound(x, y, TOP, 9)) low = y;
    if (low < 0) continue;
    box(x, low + 1, x, low + 6, C.face);
    dot(x, low + 6, C.faceDark);
  }

  const FELT = /** @type {[number, number, number, number]} */ ([6, 22, 153, 96]);
  for (let y = 0; y < 112; y++) {
    for (let x = 0; x < 160; x++) {
      if (!inRound(x, y, TOP, 9)) continue;
      let hex = C.rim;
      if (inRound(x, y, FELT, 5)) {
        hex = !inRound(x, y - 1, FELT, 5) || !inRound(x - 1, y, FELT, 5) ? C.feltShade : C.felt;
      } else if (y < 92 && (!inRound(x, y - 1, TOP, 9) || !inRound(x - 1, y, TOP, 9)))
        hex = C.rimLight;
      else if (inRound(x, y, [5, 21, 154, 97], 6)) hex = C.face;
      else if (!inRound(x, y + 2, TOP, 9) || !inRound(x + 2, y, TOP, 9)) hex = C.rimShade;
      dot(x, y, hex);
    }
  }

  // A printed ring round the middle of the felt.
  const ring = /** @type {[number, number, number, number]} */ ([57, 42, 102, 69]);
  for (let y = 40; y <= 72; y++) {
    for (let x = 55; x <= 104; x++) {
      const edge = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => !inRound(x + dx, y + dy, ring, 12));
      if (edge && inRound(x, y, ring, 12)) dot(x, y, C.feltLine);
    }
  }

  // The deck: the card back on top of the white sides of the pile.
  box(65, 45, 77, 65, OUTLINE);
  box(66, 46, 76, 64, C.white);
  box(66, 62, 76, 62, C.tray);
  box(66, 46, 76, 60, C.blue);
  box(67, 47, 75, 59, C.white);
  box(68, 48, 74, 58, C.blueDark);
  box(70, 51, 72, 55, C.gold);

  // Three stacks of chips beside it.
  for (const [x, y, top, side] of /** @type {const} */ ([
    [83, 47, C.red, C.redDark],
    [92, 50, C.blue, C.blueDark],
    [85, 57, C.gold, C.goldDark],
  ])) {
    box(x + 1, y - 1, x + 5, y + 8, OUTLINE);
    box(x, y, x + 6, y + 7, OUTLINE);
    box(x + 1, y + 1, x + 5, y + 7, side);
    for (let j = y + 4; j <= y + 6; j += 2) box(x + 1, j, x + 5, j, C.white);
    box(x + 1, y, x + 5, y + 2, top);
  }

  outline(img, OUTLINE);
  return img;
}

/**
 * The chair behind the sitter when it faces the viewer: a tall backrest with one wide splat, the seat and two front
 * legs. The gaps of the backrest are 3 px, so the floor shows through them beside the outline.
 * @param {ReturnType<typeof pen>} box
 */
function chairSouth(box) {
  // Backrest: two posts, a rounded top rail and the splat.
  plank(box, 7, 11, 9, 34);
  plank(box, 22, 11, 24, 34);
  plank(box, 13, 16, 18, 34);
  plank(box, 8, 10, 23, 15);
  plank(box, 10, 9, 21, 10);
  // Seat seen from above, its front edge and the front legs.
  box(6, 33, 25, 37, C.rim);
  box(6, 33, 25, 33, C.rimLight);
  box(6, 33, 6, 37, C.rimLight);
  box(5, 38, 26, 40, C.rimShade);
  box(5, 40, 26, 40, C.face);
  plank(box, 6, 41, 8, 46);
  plank(box, 23, 41, 25, 46);
}

/**
 * A side view facing east: the backrest post runs into the back leg, its far post shows 3 px behind and higher.
 * `drawXidachChair("w")` mirrors it and lights it again from the left.
 * @param {ReturnType<typeof pen>} box
 */
function chairEast(box) {
  // The far post and far legs.
  box(10, 17, 11, 36, C.face);
  box(11, 41, 12, 43, C.face);
  box(22, 41, 23, 43, C.face);
  // Two rails from the near post to the far one.
  box(9, 20, 10, 22, C.rimShade);
  box(9, 27, 10, 29, C.rimShade);
  // Near post and back leg.
  plank(box, 6, 18, 9, 46);
  // Seat: a light top and a front edge.
  box(8, 34, 26, 36, C.rim);
  box(8, 34, 26, 34, C.rimLight);
  box(9, 37, 27, 39, C.rimShade);
  box(9, 39, 27, 39, C.face);
  box(27, 35, 27, 36, C.rimShade);
  plank(box, 23, 40, 26, 46);
  // The stretcher between the near legs.
  box(10, 42, 22, 43, C.face);
}

/** The seat and far legs of the chair that faces away: all that is behind its sitter. @param {ReturnType<typeof pen>} box */
function chairNorth(box) {
  plank(box, 6, 38, 8, 43);
  plank(box, 23, 38, 25, 43);
  box(5, 33, 26, 37, C.rim);
  box(5, 33, 26, 33, C.rimLight);
  box(5, 33, 5, 37, C.rimLight);
  box(5, 38, 26, 39, C.rimShade);
  box(5, 39, 26, 39, C.face);
}

/**
 * The backrest of that chair, nearest the viewer: two posts down to the floor as its back legs, a rounded top rail and
 * a second rail across. It is open and narrower than the seat, so the seat and a sitter's clothes show between them.
 * @param {ReturnType<typeof pen>} box
 */
function chairNorthBack(box) {
  plank(box, 8, 28, 10, 46);
  plank(box, 21, 28, 23, 46);
  plank(box, 8, 27, 23, 31);
  plank(box, 10, 26, 21, 27);
  plank(box, 10, 37, 21, 39);
}

/**
 * One chair part, 32 x 48: "s", "e", "w", "n" or "n-back".
 * @param {"s" | "e" | "w" | "n" | "n-back"} part
 * @returns {Img}
 */
export function drawXidachChair(part) {
  const img = create(32, 48);
  const paint = {
    s: chairSouth,
    e: chairEast,
    w: chairEast,
    n: chairNorth,
    "n-back": chairNorthBack,
  };
  paint[part](pen(img));
  if (part === "w") mirrorLit(img);
  outline(img, OUTLINE);
  return img;
}

/** Mirrors the pixels left to right, then swaps the light and shade edge tones so the light stays at the left. */
function mirrorLit(/** @type {Img} */ img) {
  const src = img.data.slice();
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const from = (y * img.w + (img.w - 1 - x)) * 4;
      img.data.set(src.subarray(from, from + 4), (y * img.w + x) * 4);
    }
  }
  // The posts are the only upright planks: light their left column, shade their right.
  const box = pen(img);
  plank(box, 22, 18, 25, 46);
  plank(box, 5, 40, 8, 46);
}

/** The parts of the large set by the suffix of their frame key. */
export function drawXidachParts() {
  return {
    top: drawXidachLargeTop(),
    "chair-s": drawXidachChair("s"),
    "chair-e": drawXidachChair("e"),
    "chair-w": drawXidachChair("w"),
    "chair-n": drawXidachChair("n"),
    "chair-n-back": drawXidachChair("n-back"),
  };
}

/** The whole set, 224 x 176, as the map draws it with nobody on it. @returns {Img} */
export function drawXidachLargeSet() {
  const parts = drawXidachParts();
  const img = create(224, 176);
  const chair = (/** @type {number} */ x, /** @type {number} */ y, /** @type {Img} */ part) =>
    blit(img, part, x * 32, y * 32);
  for (const [x, y, dir] of LARGE_CHAIRS) if (dir !== "n") chair(x, y, parts[`chair-${dir}`]);
  blit(img, parts.top, 32, 32);
  for (const [x, y, dir] of LARGE_CHAIRS) {
    if (dir !== "n") continue;
    chair(x, y, parts["chair-n"]);
    chair(x, y, parts["chair-n-back"]);
  }
  return img;
}

/** The set on a wood floor at 4x, 2x and 1x, and each chair alone at 4x. */
export function largePreviewSheet() {
  const set = drawXidachLargeSet();
  const pad = 8;
  const sheet = create(set.w * 4 + pad * 2, set.h * 4 + set.h * 2 + 48 * 4 + pad * 4);
  fillRect(sheet, 0, 0, sheet.w, sheet.h, "#eadfca");
  blit(sheet, scaleNearest(set, 4), pad, pad);
  blit(sheet, scaleNearest(set, 2), pad, pad * 2 + set.h * 4);
  blit(sheet, set, pad * 2 + set.w * 2, pad * 2 + set.h * 4);
  Object.entries(drawXidachParts())
    .filter(([key]) => key !== "top")
    .forEach(([, part], i) =>
      blit(sheet, scaleNearest(part, 4), pad + i * 140, pad * 3 + set.h * 6),
    );
  return sheet;
}

function main() {
  const out = process.argv.includes("--out")
    ? resolve(process.argv[process.argv.indexOf("--out") + 1])
    : resolve(ROOT, ".cache/sprites/xidach-preview.png");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodePng(previewSheet()));
  console.log(`xidach: preview ${out}`);
  const largeOut = resolve(dirname(out), "xidach-large.png");
  writeFileSync(largeOut, encodePng(largePreviewSheet()));
  console.log(`xidach: preview ${largeOut}`);
  if (process.argv.includes("--export")) {
    writeFileSync(
      resolve(ROOT, `assets/art/export/${XIDACH_ART_KEY}.png`),
      encodePng(drawXidachTable()),
    );
    console.log(`xidach: ${XIDACH_ART_KEY}.png`);
    const large = Object.entries(drawXidachParts()).map(([part, img]) => [`.${part}`, img]);
    for (const [suffix, img] of [["", drawXidachLargeSet()], ...large]) {
      const name = `${XIDACH_ART_KEY}.large${suffix}.png`;
      writeFileSync(resolve(ROOT, "assets/art/export", name), encodePng(img));
      console.log(`xidach: ${name}`);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
