// GAME-038: the 4 starter pets (VIS-08, OQ-251/252/256), pixel grids in code, 16 x 16 px cells (D138).
// Run `pnpm sprites:pets` to write assets/art/export/pet.*.png and .cache/sprites/pets-preview.png, then
// `pnpm sprites:pack --keep-atlas`. Pets are never recoloured: every pixel is a style guide section 3 colour.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { drawText } from "./font.mjs";
import { encodePng } from "./png.mjs";
import { blit, create, fillRect, flipX, rgba, scaleNearest } from "./raster.mjs";

/** Same ids and order as PET_IDS in src/lib/sprites/wardrobe.ts (pets.test.ts checks it). */
export const PET_IDS = ["cat_orange", "cat_black", "shiba", "corgi"];

const SIZE = 16;
export const OUTLINE = "#2a3140";
/** The shared contact shadow of the pet layer: `#202a3a` at the alpha of the committed `avatar.shadow` (78). */
export const SHADOW_COLOUR = "#202a3a";
export const SHADOW_ALPHA = 78;

/**
 * Role letters shared by every pet: O outline, B body, S shade, L light (belly, cheeks, paws), E eye, N nose,
 * T inner ear. Only colours from the style guide section 3 table (Gingerbread, Gold, Wood, PC greys, Accent warm).
 */
export const PET_LEGENDS = {
  cat_orange: {
    O: OUTLINE,
    B: "#c98a4b",
    S: "#a86d36",
    L: "#f3e6d0",
    E: OUTLINE,
    N: "#e8b8a0",
    T: "#e8b8a0",
  },
  cat_black: {
    // Light rim (wall top) instead of the shared outline, so the dark body reads on dark backgrounds (Ming, D138).
    O: "#8b95a7",
    B: "#3a4250",
    S: "#262b33",
    L: "#4a515d",
    E: "#f2c14e",
    N: "#e8b8a0",
    T: "#e8b8a0",
  },
  shiba: {
    O: OUTLINE,
    B: "#d29a62",
    S: "#b98450",
    L: "#fbf7f0",
    E: OUTLINE,
    N: OUTLINE,
    T: "#e8b8a0",
  },
  corgi: {
    O: OUTLINE,
    B: "#c98a4b",
    S: "#a86d36",
    L: "#fbf7f0",
    E: OUTLINE,
    N: OUTLINE,
    T: "#e8b8a0",
  },
};

/** Which drawing a pet uses: the two cats share their geometry. */
const SHAPE = { cat_orange: "cat", cat_black: "cat", shiba: "shiba", corgi: "corgi" };

// Shared sit and sleep bodies (below each pet's own head rows). Rows are right-padded with "." to 16.
const SIT_BODY_S = [
  ".....OBLLBO",
  "....OBBLLBBO",
  "...OBBBLLBBBO",
  "...OBBBBBBBBO",
  "...OBLOBBOLBO",
  "...OOOOOOOOOO",
];
const SIT_BODY_N = [
  ".....OBBBBO",
  "....OBBBBBBO",
  "...OBBBBBBBBO",
  "...OBBBSSBBBO",
  "...OBBBSSBBBO",
  "...OOOOOOOOOO",
];
const SIT_BODY_E = [
  ".......OBBBBBLLO",
  "......OBBBBBBLLO",
  "....OOBBBBBBBLLO",
  "...OBBBBBBBBBBLO",
  "..OBBBBBBBBBBBBO",
  "OSOBBBBBBBBBOLLO",
  "..OOOOOOOOOOOOO",
];
const SLEEP_BODY = [
  "...OOOOOOOOOOOOO",
  "..OBBBBBBBBBBBBO",
  ".OBBBBBBBBBBEEBO",
  ".OBBBBBBBBLLLLNO",
  "..OOOOOOOOOOOOO",
];

/**
 * Per shape and view: `top` (rows above the legs, from the first ear row down), the leg `stamp` and the leg x
 * positions. Walk frame 0 is the standing frame.
 */
const SHAPES = {
  cat: {
    e: {
      top: [
        "........OO...OO",
        "OO......OTOOOTO",
        "OBO.....OBBBBBBO",
        "OBOOOOOOOBBBBEBO",
        "OBBBBBBBBBBBLLNO",
        ".OOBBBBBBBBBBBBO",
        "..OBBBBBLLLBBBO",
        "..OOOOOOOOOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [3, 9],
    },
    s: {
      top: [
        "....OO....OO",
        "....OTOOOOTO",
        "....OBBBBBBO",
        "....OBEBBEBO",
        "....OBLNNLBO",
        "....OBBBBBBO",
        ".....OBLLBO",
        ".....OBLLBO",
        ".....OOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [5, 8],
    },
    n: {
      top: [
        "....OO....OO",
        "....OBOOOOBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        ".....OBSSBO",
        ".....OBSSBO",
        ".....OOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [5, 8],
    },
    headE: [
      "........OO...OO",
      "........OTOOOTO",
      "........OBBBBBBO",
      "........OBBBBEBO",
      "........OBBBLLNO",
    ],
    earsSleep: "..........OO.OO",
  },
  shiba: {
    e: {
      top: [
        ".........O...O",
        "..OOO...OTO.OTO",
        ".OBBBO..OBBBBBBO",
        ".OBLBO..OBBBBEBO",
        ".OBBBOOOOBBBLLNO",
        ".OOBBBBBBBBBLLLO",
        "..OBBBBBBBBBBBO",
        "..OBBBBBBBLLLLO",
        "..OOOOOOOOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [3, 10],
    },
    s: {
      top: [
        ".....O....O",
        "....OTOOOOTO",
        "....OBBBBBBO",
        "....OBEBBEBO",
        "....OLLNNLLO",
        "....OBLLLLBO",
        ".....OBLLBO",
        ".....OBLLBO",
        ".....OOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [5, 8],
    },
    n: {
      top: [
        ".....O....O",
        "....OBOOOOBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        ".....OBLLBO",
        ".....OBLLBO",
        ".....OOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [5, 8],
    },
    headE: [
      ".........O...O",
      "........OTO.OTO",
      "........OBBBBBBO",
      "........OBBBBEBO",
      "........OBBLLLNO",
    ],
    earsSleep: "..........O...O",
  },
  corgi: {
    e: {
      top: [
        "........OO...OO",
        ".......OTTO.OTTO",
        "........OBBBBBBO",
        "........OBBLBEBO",
        "........OBLLLLNO",
        ".OOOOOOOOBBLLLLO",
        "OBBBBBBBBBBBBLLO",
        "OBBSSBBBBBBBLLLO",
        ".OBBBBBBBBBBLLO",
        ".OOOOOOOOOOOOO",
      ],
      stamp: ["OBO", "OLO"],
      xs: [2, 9],
    },
    s: {
      top: [
        "...OO......OO",
        "..OTTOOOOOOTTO",
        "...OTBBBBBBTO",
        "....OBEBBEBO",
        "....OBLNNLBO",
        "....OBLLLLBO",
        "....OBLLLLBO",
        "...OBBBLLBBBO",
        "...OBBBBBBBBO",
        "...OOOOOOOOOO",
      ],
      stamp: ["OBO", "OLO"],
      xs: [4, 9],
    },
    n: {
      top: [
        "...OO......OO",
        "..OTTOOOOOOTTO",
        "...OTBBBBBBTO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "...OBBBBBBBBO",
        "...OBBBSSBBBO",
        "...OBBBBBBBBO",
        "...OOOOOOOOOO",
      ],
      stamp: ["OBO", "OBO"],
      xs: [4, 9],
    },
    headE: [
      "........OO...OO",
      ".......OTTO.OTTO",
      "........OBBBBBBO",
      "........OBBLBEBO",
      "........OBLLLLNO",
    ],
    earsSleep: "........OOO..OOO",
  },
};

/** @param {string} row */
const pad = (row) => row.padEnd(SIZE, ".");

/** Rows (any count up to 16) bottom-aligned into a 16-row grid. @param {string[]} rows */
function bottomAlign(rows) {
  return [...Array(SIZE - rows.length).fill("."), ...rows].map(pad);
}

/**
 * The leg rows of one walk frame: two legs at `xs` (`dx` shifts, a lifted leg is one row shorter and capped).
 * @param {{ stamp: string[], xs: number[] }} view @param {[number, number][]} legs [dx, lift] for the two legs
 */
function legRows(view, legs) {
  const n = view.stamp.length;
  const rows = Array.from({ length: n }, () => Array(SIZE).fill("."));
  view.xs.forEach((x0, i) => {
    const [dx, lift] = legs[i];
    const stamp = lift ? [...view.stamp.slice(0, n - 1 - lift), "OOO"] : view.stamp;
    stamp.forEach((s, y) => {
      [...s].forEach((ch, k) => {
        rows[y][x0 + dx + k] = ch;
      });
    });
  });
  return rows.map((r) => r.join(""));
}

// Per frame, per leg: [dx, lift]. Frame 0 stands; 1 and 3 swing the legs; 2 stands with one leg raised.
const GAIT_E = [
  [
    [0, 0],
    [0, 0],
  ],
  [
    [-1, 0],
    [1, 0],
  ],
  [
    [0, 0],
    [0, 1],
  ],
  [
    [1, 0],
    [-1, 0],
  ],
];
const GAIT_FRONT = [
  [
    [0, 0],
    [0, 0],
  ],
  [
    [0, 1],
    [0, 0],
  ],
  [
    [0, 0],
    [0, 0],
  ],
  [
    [0, 0],
    [0, 1],
  ],
];

/** All 16 rows of a pet frame (rows of 16 letters and dots). @param {string} id @param {string} anim @param {string} dir @param {number} frame */
export function gridRows(id, anim, dir, frame) {
  const shape = SHAPES[SHAPE[id]];
  if (anim === "walk") {
    const view = shape[dir];
    const gait = (dir === "e" ? GAIT_E : GAIT_FRONT)[frame];
    return bottomAlign([...view.top, ...legRows(view, gait)]);
  }
  if (anim === "sit") {
    if (dir === "e") return bottomAlign([...shape.headE, ...SIT_BODY_E]);
    const body = dir === "s" ? SIT_BODY_S : SIT_BODY_N;
    return bottomAlign([...shape[dir].top.slice(0, 6), ...body]);
  }
  return bottomAlign([shape.earsSleep, ...SLEEP_BODY]);
}

/** The 65 keys: per pet walk s/e/n 0..3, sit s/e/n, sleep; then the shared shadow (`w` is the mirrored `e`). */
export const PET_KEYS = [
  ...PET_IDS.flatMap((id) => [
    ...["s", "e", "n"].flatMap((d) => [0, 1, 2, 3].map((i) => `pet.${id}.walk.${d}.${i}`)),
    ...["s", "e", "n"].map((d) => `pet.${id}.sit.${d}`),
    `pet.${id}.sleep`,
  ]),
  "pet.shadow",
];

/** The 16 rows of a pet frame key. @param {string} key */
export function keyRows(key) {
  const [, id, anim, a, b] = key.split(".");
  if (anim === "walk") return gridRows(id, "walk", a, Number(b));
  if (anim === "sit") return gridRows(id, "sit", a, 0);
  return gridRows(id, "sleep", "e", 0);
}

/** Soft ellipse about 10 x 3 px on rows 13-15 of the cell, `#202a3a` at 30% (alpha 78). */
export const SHADOW_ROWS = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "....OOOOOOOO....",
  "...OOOOOOOOOO...",
  "....OOOOOOOO....",
];

/** The 16 x 16 frame of an export key. @param {string} key */
export function buildFrame(key) {
  const img = create(SIZE, SIZE);
  if (key === "pet.shadow") {
    const [r, g, b] = rgba(SHADOW_COLOUR);
    SHADOW_ROWS.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch !== ".") img.data.set([r, g, b, SHADOW_ALPHA], (y * SIZE + x) * 4);
      }),
    );
    return img;
  }
  const legend = PET_LEGENDS[key.split(".")[1]];
  keyRows(key).forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== ".") fillRect(img, x, y, 1, 1, legend[ch]);
    }),
  );
  return img;
}

/** Alpha-blends src over dst at (dx, dy). @param {import("./raster.mjs").Img} dst @param {import("./raster.mjs").Img} src @param {number} dx @param {number} dy */
function over(dst, src, dx, dy) {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const s = (y * src.w + x) * 4;
      const a = src.data[s + 3] / 255;
      if (a === 0) continue;
      const d = ((dy + y) * dst.w + dx + x) * 4;
      for (let c = 0; c < 3; c++)
        dst.data[d + c] = Math.round(src.data[s + c] * a + dst.data[d + c] * (1 - a));
      dst.data[d + 3] = 255;
    }
}

const LIGHT = "#eef1f5";
const DARK = "#202a3a";

/** A 32 x 32 map tile with the pet at its anchor [8, 16] over the pet shadow. @param {string} id @param {string} key @param {boolean} flip */
function tile(id, key, flip) {
  const t = create(32, 32);
  const shadow = buildFrame("pet.shadow");
  const frame = buildFrame(key);
  over(t, flip ? flipX(shadow) : shadow, 8, 16);
  over(t, flip ? flipX(frame) : frame, 8, 16);
  return t;
}

/** The (key, mirrored) frames of one sheet row. @param {string} id */
function sheetFrames(id) {
  const p = `pet.${id}`;
  /** @type {[string, boolean][]} */
  const out = [];
  for (const d of ["s", "e", "n", "w"])
    for (let i = 0; i < 4; i++) out.push([`${p}.walk.${d === "w" ? "e" : d}.${i}`, d === "w"]);
  for (const d of ["s", "e", "n", "w"]) out.push([`${p}.sit.${d === "w" ? "e" : d}`, d === "w"]);
  out.push([`${p}.sleep`, false], [`${p}.sleep`, true]);
  return out;
}

/** Review sheet (D138): per pet one row at 2x and one at 1x, on a light and a dark panel. */
export function buildPreview() {
  const N = 22;
  const PW = N * 64 + 12;
  const ROW2 = 70;
  const ROW1 = 38;
  const PH = 10 + PET_IDS.length * (ROW2 + ROW1 + 8);
  const sheet = create(PW, PH * 2);
  [
    [LIGHT, DARK],
    [DARK, LIGHT],
  ].forEach(([bg, fg], p) => {
    const oy = p * PH;
    fillRect(sheet, 0, oy, PW, PH, bg);
    const label = (/** @type {string} */ s, /** @type {number} */ x, /** @type {number} */ y) =>
      drawText(sheet, x, oy + y, s, fg);
    // The font has no space glyph: one label per group, placed at its first frame.
    [
      ["walk.s", 0],
      ["walk.e", 4],
      ["walk.n", 8],
      ["walk.w", 12],
      ["sit.sewn", 16],
      ["sleep", 20],
    ].forEach(([t, i]) => label(/** @type {string} */ (t), 6 + /** @type {number} */ (i) * 64, 2));
    PET_IDS.forEach((id, r) => {
      const y0 = 10 + r * (ROW2 + ROW1 + 8);
      label(id.replace("_", "-"), 6, y0);
      sheetFrames(id).forEach(([key, flip], i) => {
        blit(sheet, scaleNearest(tile(id, key, flip), 2), 6 + i * 64, oy + y0 + 6);
        blit(sheet, tile(id, key, flip), 6 + i * 32, oy + y0 + ROW2 + 4);
      });
    });
  });
  return sheet;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const dir = resolve(root, "assets/art/export");
  const preview = resolve(root, ".cache/sprites/pets-preview.png");
  mkdirSync(dir, { recursive: true });
  mkdirSync(dirname(preview), { recursive: true });
  for (const key of PET_KEYS) writeFileSync(resolve(dir, `${key}.png`), encodePng(buildFrame(key)));
  writeFileSync(preview, encodePng(buildPreview()));
  console.log(`sprites:pets: ${PET_KEYS.length} frames in ${dir}, ${preview}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
