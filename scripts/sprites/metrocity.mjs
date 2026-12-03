// MetroCity generator (GAME-005, VIS-03). Single home of the measured MetroCity constants. Writes the derive files
// (assets/art/derive/metrocity-*.json) and merges the `derived` source and the MetroCity avatar sprites into
// assets/art/sprite-map.json. Then run `pnpm sprites:derive` and `pnpm format`. Node built-ins only.
// CLI: `node scripts/sprites/metrocity.mjs`. Measurements and choices: work/tickets/GAME-005/impl-log.md.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT } from "./pack.mjs";

const SRC = "assets/art/sources/metrocity/v1";
export const SOURCES = {
  body: `${SRC}/CharacterModel/Character Model.png`,
  shadow: `${SRC}/CharacterModel/Shadow.png`,
  hair: `${SRC}/Hair/Hairs.png`,
  outfit: `${SRC}/Outfits/Outfit5.png`,
};

export const DIRS = /** @type {const} */ (["s", "e", "n", "w"]);
const CELL = 32;

/** Row of "Character Model.png" used as the base (row 0: lightest skin; no row has exactly three skin shades). */
export const SKIN_ROW = 0;
/** First source frame of each direction block (every block is 6 frames: front, side facing right, back, side facing left). */
export const DIR_COLUMNS = { s: 0, e: 6, n: 12, w: 18 };
/** Source frame used as `stand`. */
export const STAND_SRC = 0;
/** Source frames of walk.0..3 (source frame 3 is a second neutral pose, near-identical to 0, and is dropped). */
export const WALK_SRC = [1, 2, 4, 5];
/** Head and hair box `[x, y, w, h]` in cell pixels: the union of the head and the chosen hair styles over frame 0. */
export const HEAD_BOX = [8, 1, 16, 18];
/** First row (exclusive) below the head per direction: head rows are HEAD_BOX y .. NECK_Y - 1. */
export const NECK_Y = { s: 18, e: 19, n: 19, w: 19 };
/** Head displacement `[dx, dy]` against frame 0 for [stand, walk.0..3] (the whole figure bobs 1 px up on source 1, 2, 4, 5). */
export const HEAD_OFFSET = {
  s: [
    [0, 0],
    [0, -1],
    [0, -1],
    [0, -1],
    [0, -1],
  ],
  e: [
    [0, 0],
    [0, -1],
    [0, -1],
    [0, -1],
    [0, -1],
  ],
  n: [
    [0, 0],
    [0, -1],
    [0, -1],
    [0, -1],
    [0, -1],
  ],
  w: [
    [0, 0],
    [0, -1],
    [0, -1],
    [0, -1],
    [0, -1],
  ],
};
/** Hairs.png row of hair style 1 (short), 2 (medium bob), 3 (long). */
export const HAIR_ROWS = { 1: 3, 2: 7, 3: 5 };

const OUTLINE = "#2a3140";
const WHITE = "#ffffff";
const JEANS = ["#2d95ec", "#247cc6", "#1965a5", "#0f2e65"];
const SHOES = ["#b45131", "#812238", "#da633d"];
/** Colours a recolourable layer may hold besides the index colours (outline, eye white, jeans, shoes; shadow below). */
export const FIXED_COLOURS = [OUTLINE, WHITE, ...JEANS, ...SHOES];
export const SHADOW_COLOUR = "#202a3a";

/** @param {Record<string, string[]>} groups @returns {Record<string, string>} */
const mapOf = (groups) =>
  Object.fromEntries(Object.entries(groups).flatMap(([to, froms]) => froms.map((f) => [f, to])));

export const SKIN_MAP = mapOf({
  light: ["#ffecdb", "#fff2ec", "#fff7f4", "#fff6f2"],
  mid: ["#ffd3aa", "#d0d0d0"],
  dark: [
    "#e1ad95",
    "#e1aa91",
    "#ea9578",
    "#c4a68e",
    "#c1a496",
    "#ba917e",
    "#b48d7c",
    "#b0886c",
    "#ad8572",
  ],
  [OUTLINE]: [
    "#705e56",
    "#594b45",
    "#564842",
    "#403632",
    "#5f4f3f",
    "#595959",
    "#4f4f4f",
    "#191919",
    "#000000",
    "#9b7462",
    "#7b6860",
  ],
  [WHITE]: ["#ffffff"],
});
export const HAIR_MAP = mapOf({
  light: ["#fba327", "#e8941e", "#fbf236", "#464646"],
  mid: ["#cc741d", "#242424"],
  dark: ["#9f5413", "#9e510d", "#bd600f"],
  [OUTLINE]: ["#441319", "#451b1d", "#591a22", "#000000"],
});
export const SHIRT_MAP = {
  ...mapOf({
    light: ["#eeeeee"],
    mid: ["#d4d4d4"],
    dark: ["#bdbdbd"],
    [OUTLINE]: ["#4c4c4c", "#120308"],
  }),
  ...Object.fromEntries([...JEANS, ...SHOES].map((c) => [c, c])),
};
export const SHADOW_MAP = { "#000000": SHADOW_COLOUR };

/** Every MetroCity key of the atlas, in key order. */
export const METROCITY_KEYS = (() => {
  /** @type {string[]} */
  const keys = ["avatar.shadow"];
  for (const l of ["body", "shirt"])
    for (const d of DIRS) {
      keys.push(`avatar.${l}.stand.${d}`);
      for (let i = 0; i < 4; i++) keys.push(`avatar.${l}.walk.${d}.${i}`);
    }
  for (const d of DIRS) keys.push(`avatar.head.${d}`);
  for (const s of [1, 2, 3]) for (const d of DIRS) keys.push(`avatar.hair.${s}.${d}`);
  return keys.sort();
})();

const [BX, BY, BW, BH] = HEAD_BOX;
/** Frames of the body and shirt sheets: column 0 = stand, 1..4 = walk.0..3; source frame per column. */
const FRAME_SRC = [STAND_SRC, ...WALK_SRC];
/** @param {number} frame @param {number} row @returns {[number, number, number, number]} */
const cellRect = (frame, row) => [frame * CELL, row * CELL, CELL, CELL];

/** @param {string} sheet @param {[number, number]} size @param {any[]} cells */
const spec = (sheet, size, cells) => ({
  out: { sheet: `assets/art/derived/${sheet}.png`, size },
  cells,
});

/** The derive specs, `{ "<name>.json": spec }`. */
export function deriveSpecs() {
  const body = [];
  const shirt = [];
  const head = [];
  const hair = [];
  DIRS.forEach((d, r) => {
    FRAME_SRC.forEach((src, i) => {
      const at = [i * CELL, r * CELL];
      const rect = cellRect(DIR_COLUMNS[d] + src, 0);
      const [dx, dy] = HEAD_OFFSET[d][i];
      body.push({
        at,
        src: SOURCES.body,
        rect: cellRect(DIR_COLUMNS[d] + src, SKIN_ROW),
        steps: [{ clear: [BX + dx, BY + dy, BW, NECK_Y[d] - BY] }, { map: SKIN_MAP, strict: true }],
      });
      shirt.push({
        at,
        src: SOURCES.outfit,
        rect,
        steps: [{ map: SHIRT_MAP, strict: true }],
      });
    });
    head.push({
      at: [r * CELL, 0],
      src: SOURCES.body,
      rect: cellRect(DIR_COLUMNS[d] + STAND_SRC, SKIN_ROW),
      steps: [{ keepRects: [[BX, BY, BW, NECK_Y[d] - BY]] }, { map: SKIN_MAP, strict: true }],
    });
    [1, 2, 3].forEach((style, s) => {
      hair.push({
        at: [r * CELL, s * CELL],
        src: SOURCES.hair,
        rect: cellRect(DIR_COLUMNS[d] + STAND_SRC, HAIR_ROWS[/** @type {1 | 2 | 3} */ (style)]),
        steps: [{ keepRects: [[BX, BY, BW, BH]] }, { map: HAIR_MAP, strict: true }],
      });
    });
  });
  const shadow = [
    {
      at: [0, 0],
      src: SOURCES.shadow,
      rect: [0, 0, CELL, CELL],
      steps: [{ map: SHADOW_MAP, strict: true }],
    },
  ];
  const w = FRAME_SRC.length * CELL;
  return {
    "metrocity-body.json": spec("metrocity-body", [w, 4 * CELL], body),
    "metrocity-head.json": spec("metrocity-head", [4 * CELL, CELL], head),
    "metrocity-shirt.json": spec("metrocity-shirt", [w, 4 * CELL], shirt),
    "metrocity-hair.json": spec("metrocity-hair", [4 * CELL, 3 * CELL], hair),
    "metrocity-shadow.json": spec("metrocity-shadow", [CELL, CELL], shadow),
  };
}

/** The `derived` source and the MetroCity sprite-map entries. */
export function spriteMapEntries() {
  const source = {
    files: Object.fromEntries(
      ["body", "head", "shirt", "hair", "shadow"].map((n) => [
        `metrocity-${n}`,
        `assets/art/derived/metrocity-${n}.png`,
      ]),
    ),
    tile: 32,
    pack: "MetroCity Free Top Down Character Pack, JIK-A-4 (CC0)",
  };
  /** @type {Record<string, any>} */
  const sprites = {};
  /** @param {string} key @param {string} sheet @param {number[]} rect @param {object} [extra] */
  const put = (key, sheet, rect, extra = {}) => {
    sprites[key] = { source: "derived", sheet, rect, scale: 1, tiles: [1, 1], ...extra };
  };
  DIRS.forEach((d, r) => {
    for (let i = 0; i < FRAME_SRC.length; i++) {
      const name = i === 0 ? `stand.${d}` : `walk.${d}.${i - 1}`;
      const rect = [i * CELL, r * CELL, CELL, CELL];
      const [dx, dy] = HEAD_OFFSET[d][i];
      put(`avatar.body.${name}`, "metrocity-body", rect, { head: [BX + dx, BY + dy] });
      put(`avatar.shirt.${name}`, "metrocity-shirt", rect);
    }
    put(`avatar.head.${d}`, "metrocity-head", [r * CELL + BX, BY, BW, NECK_Y[d] - BY], {
      anchor: [-BX, -BY],
    });
    [1, 2, 3].forEach((s, i) => {
      put(`avatar.hair.${s}.${d}`, "metrocity-hair", [r * CELL + BX, i * CELL + BY, BW, BH], {
        anchor: [-BX, -BY],
      });
    });
  });
  put("avatar.shadow", "metrocity-shadow", [0, 0, CELL, CELL]);
  return { source, sprites };
}

const DOC =
  "derived = sheets cut from assets/art/sources/ by assets/art/derive/*.json (pnpm sprites:derive, committed in assets/art/derived/). MetroCity entries are generated by scripts/sprites/metrocity.mjs. Head and hair anchors are [-bx, -by] of the head box (the pack negates them), so they land on the head spot when a body frame has no head.";

function main() {
  const root = ROOT;
  const specs = deriveSpecs();
  for (const [name, s] of Object.entries(specs))
    writeFileSync(join(root, "assets/art/derive", name), `${JSON.stringify(s)}\n`);
  const path = join(root, "assets/art/sprite-map.json");
  const map = JSON.parse(readFileSync(path, "utf8"));
  const { source, sprites } = spriteMapEntries();
  map.sources.derived = source;
  if (!map._doc.includes(DOC)) map._doc.push(DOC);
  map.sprites = { ...map.sprites, ...sprites };
  writeFileSync(path, `${JSON.stringify(map)}\n`);
  console.log(
    `metrocity: ${Object.keys(specs).length} derive files, ${Object.keys(sprites).length} sprites`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
