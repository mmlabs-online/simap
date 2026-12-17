// MetroCity generator (GAME-005 base, GAME-006 seated frames, GAME-007 blink and hair styles, GAME-011 sit<->stand transition, SIM-090.2 wave frames, SIM-090.3 seated wave frames; VIS-03). Single home of the measured MetroCity constants. Writes the derive files
// (assets/art/derive/metrocity-*.json) and merges the `derived` source and the MetroCity avatar sprites into
// assets/art/sprite-map.json. Then run `pnpm sprites:derive` and `pnpm format`. Node built-ins only.
// CLI: `node scripts/sprites/metrocity.mjs`. Measurements and choices: work/tickets/GAME-005, GAME-006 and GAME-007 impl-log.md.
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
/**
 * Hairs.png row of every built-in hair style (GAME-007). Styles 1-3 keep their slot (short, medium bob, long) and are never
 * re-cut; 4+ are the other rows that fit HEAD_BOX (row 4, a near-duplicate of 3, is left out): 4 spiky short, 5 curly long,
 * 6 full layered, 7 close crop. Names are neutral; Admin data names them later.
 */
export const HAIR_ROWS = { 1: 3, 2: 7, 3: 5, 4: 0, 5: 6, 6: 2, 7: 1 };
/** Style ids in sheet row order (styles 1-3 keep rows 0-2). */
export const HAIR_STYLE_IDS = Object.keys(HAIR_ROWS).map(Number);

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
/** Extra strict colour mappings of the Hairs.png rows of styles 4+ (by source row): merged over HAIR_MAP, never used for styles 1-3. Light / mid / dark / outline by luminance. */
export const HAIR_ROW_MAP = {
  0: mapOf({
    mid: ["#641703"],
    light: ["#7a2500"],
    dark: ["#4b0802", "#4c0700", "#480714"],
    [OUTLINE]: ["#320000"],
  }),
  1: mapOf({
    light: ["#f0e1de", "#fff1ef"],
    mid: ["#daccc9", "#e9d7d4"],
    dark: ["#b0a6a3", "#bfb6b3"],
  }),
  2: mapOf({
    light: ["#ff9b80", "#ffc199"],
    mid: ["#f8774d"],
    dark: ["#b12c23", "#d63429"],
    [OUTLINE]: ["#891a21", "#8c1a22"],
  }),
  6: mapOf({
    light: ["#606060"],
    mid: ["#424242"],
    dark: ["#242424"],
  }),
};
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

/** Rows the seated figure is lowered against `stand` (VIS-03: 3-4 px), one value for every direction and layer. */
export const SIT_DROP = 3;
/** Horizontal shift of the seated figure per direction (0: the stand torso already sits on the chair centre). */
export const SIT_DX = { s: 0, e: 0, n: 0, w: 0 };
/** Full-width rows cut off the bottom of every seated cell before the drop (they would fall out of the cell). */
const BOTTOM = [0, CELL - SIT_DROP, CELL, SIT_DROP];
/** Rects of the stand cell cleared before the drop (legs); the union always covers BOTTOM. e/w: everything below the torso (row 25) is redrawn. */
export const LEG_CUT = {
  s: [BOTTOM],
  e: [[0, 25, CELL, CELL - 25]],
  n: [[0, 28, CELL, CELL - 28]],
  w: [[0, 25, CELL, CELL - 25]],
};
/** Cell row of the hips' underside (lowest torso row) after the drop, per direction. */
export const SEAT_ROW = { s: 27, e: 27, n: 27, w: 27 };
/** Rows every seated frame (and its head) is drawn above the cell origin so the hips land in the chair seat band; written as the frame anchor (the pack negates it). Effective hips row = SEAT_ROW - SIT_LIFT. */
export const SIT_LIFT = { s: 8, e: 9, n: 7, w: 9 };
/** Tile-relative `[top, bottom]` rows of the seat mass of the Standard chair `chair.office.<d>` (measured from the atlas). */
export const CHAIR_SEAT = { s: [-7, 20], e: [-4, 18], n: [1, 20], w: [-4, 18] };

/** Rows the transition (half-crouch) figure is lowered against `stand`: about half of SIT_DROP, rounded up so it reads at 1x (GAME-011). */
export const TRANS_DROP = 2;
/** Rows the transition frame (and its head) is drawn above the cell origin, written as the frame anchor; about half of SIT_LIFT. Effective hips row = SEAT_ROW - SIT_DROP + TRANS_DROP - TRANS_LIFT. */
export const TRANS_LIFT = { s: 4, e: 5, n: 4, w: 5 };
/** Rect per direction of the stand cell removed (TRANS_DROP rows of the thigh band, just below the hips) before everything above it is shifted down by TRANS_DROP, so the legs close up and the feet stay. */
export const TRANS_CUT = {
  s: [0, 26, CELL, TRANS_DROP],
  e: [0, 26, CELL, TRANS_DROP],
  n: [0, 26, CELL, TRANS_DROP],
  w: [0, 26, CELL, TRANS_DROP],
};

/** Palette of every paint grid: index shades, outline, eye white, jeans 1-4, shoes a-c. */
export const PAINT_PALETTE = {
  l: "light",
  m: "mid",
  d: "dark",
  o: OUTLINE,
  w: WHITE,
  1: JEANS[0],
  2: JEANS[1],
  3: JEANS[2],
  4: JEANS[3],
  a: SHOES[0],
  b: SHOES[1],
  c: SHOES[2],
};
/** Skin version of a shirt-layer grid: jeans shades -> skin shades, navy edge -> outline, shoes -> skin. */
const SKIN_OF = { 1: "l", 2: "m", 3: "d", 4: "o", a: "m", b: "d", c: "l" };
/** @param {string[]} rows */
const skinRows = (rows) =>
  rows.map((r) =>
    [...r].map((c) => /** @type {Record<string, string>} */ (SKIN_OF)[c] ?? c).join(""),
  );
/** @typedef {{ at: [number, number], rows: string[] }} Grid */
/** @param {Grid} g @returns {Grid} x -> 32 - x - width, every row reversed. */
export const mirrorPaint = (g) => ({
  at: [CELL - g.at[0] - g.rows[0].length, g.at[1]],
  rows: g.rows.map((r) => [...r].reverse().join("")),
});

/** Shirt-layer sit grids (jeans and shoes; `.` keeps the stand pixel, `-` clears it). The body layer gets the same silhouette in skin. */
const SIT_SHIRT = {
  // Knees forward: the stand jeans block (rows 28-30) gets a darker band above the shoes.
  s: { at: [12, 28], rows: ["41322314", "41122114", "41333314", "........"] },
  // Seat edge under the shirt: no shoes, the jeans block is closed by an outline row.
  n: { at: [12, 31], rows: ["oooooooo"] },
  // Thigh forward from the hip (x13-21), shin and shoe at the knee (x19-23).
  e: { at: [12, 28], rows: [".4111111114.", ".4333333224.", ".......4234.", ".......obaco"] },
};
/** @type {Record<"s" | "e" | "n" | "w", Grid>} */
export const SIT_GRIDS = {
  ...SIT_SHIRT,
  w: mirrorPaint(SIT_SHIRT.e),
};
/** Type.1 grids: arms only (never head or torso). Body layer = skin arms, shirt layer = sleeves. `w` = `e` mirrored. */
const TYPE_E = {
  body: { at: [18, 27], rows: ["mo"] },
  shirt: { at: [18, 27], rows: ["-"] },
};
/** @type {Record<"body" | "shirt", Record<"s" | "e" | "n" | "w", Grid>>} */
export const TYPE_GRIDS = {
  body: {
    s: { at: [11, 26], rows: ["o........o", "-........-"] },
    n: { at: [20, 26], rows: ["o", "-"] },
    e: TYPE_E.body,
    w: mirrorPaint(TYPE_E.body),
  },
  shirt: {
    s: { at: [10, 25], rows: ["m..........m"] },
    n: { at: [21, 25], rows: ["m"] },
    e: TYPE_E.shirt,
    w: mirrorPaint(TYPE_E.shirt),
  },
};

/** Wave grids (SIM-090.2, front only) in stand-cell coordinates: the character's right arm (viewer's left) is raised, elbow bent, with the hand 2 px further out in frame 1. `-` clears the hanging arm, the sleeve is redrawn from the shoulder. Everything outside WAVE_RECT is the stand cell. */
/** @type {Record<"body" | "shirt", [Grid, Grid]>} */
export const WAVE_GRIDS = {
  body: [
    {
      at: [2, 13],
      rows: [
        "...ooo....",
        "..olmmo...",
        "..olmmo...",
        "..olmmo...",
        "...olmo...",
        "...olmo...",
        "...olmo...",
        "...omdo...",
        "...omdo---",
        "...oooo---",
        ".......---",
        "........--",
      ],
    },
    {
      at: [2, 13],
      rows: [
        ".ooo......",
        "olmmo.....",
        "olmmo.....",
        "olmmo.....",
        "..olmo....",
        "..olmo....",
        "...olmo...",
        "...omdo...",
        "...omdo---",
        "...oooo---",
        ".......---",
        "........--",
      ],
    },
  ],
  shirt: [
    { at: [8, 19], rows: [".oo.", ".ll.", ".mm.", ".ooo"] },
    { at: [8, 19], rows: [".oo.", ".ll.", ".mm.", ".ooo"] },
  ],
};
/** Union box `[x, y, w, h]` of the wave grids: the only pixels that differ from `stand.s`. */
export const WAVE_RECT = (() => {
  const gs = [...WAVE_GRIDS.body, ...WAVE_GRIDS.shirt];
  const x0 = Math.min(...gs.map((g) => g.at[0]));
  const y0 = Math.min(...gs.map((g) => g.at[1]));
  const x1 = Math.max(...gs.map((g) => g.at[0] + g.rows[0].length));
  const y1 = Math.max(...gs.map((g) => g.at[1] + g.rows.length));
  return /** @type {[number, number, number, number]} */ ([x0, y0, x1 - x0, y1 - y0]);
})();

/** @param {Grid} g @param {number} dx @param {number} dy @returns {Grid} */
const shiftGrid = (g, dx, dy) => ({ at: [g.at[0] + dx, g.at[1] + dy], rows: g.rows });
/** Seated wave grids (SIM-090.3, front seats only): the stand wave arm shifted like the sit cell shifts the upper body (`SIT_DX.s`, `SIT_DROP`), so it sits on the torso the same way. */
export const SIT_WAVE_GRIDS = {
  body: WAVE_GRIDS.body.map((g) => shiftGrid(g, SIT_DX.s, SIT_DROP)),
  shirt: WAVE_GRIDS.shirt.map((g) => shiftGrid(g, SIT_DX.s, SIT_DROP)),
};
/** Union box `[x, y, w, h]` of the seated wave grids: the only pixels that differ from `sit.s`. */
export const SIT_WAVE_RECT = (() => {
  const gs = [...SIT_WAVE_GRIDS.body, ...SIT_WAVE_GRIDS.shirt];
  const x0 = Math.min(...gs.map((g) => g.at[0]));
  const y0 = Math.min(...gs.map((g) => g.at[1]));
  const x1 = Math.max(...gs.map((g) => g.at[0] + g.rows[0].length));
  const y1 = Math.max(...gs.map((g) => g.at[1] + g.rows.length));
  return /** @type {[number, number, number, number]} */ ([x0, y0, x1 - x0, y1 - y0]);
})();

/** Blink grids (GAME-007) in head-cell coordinates: the eye (white and pupil) closes to a 1 px lid line, the rest of the eye box becomes skin. `n` shows no eyes (a copy of the head), `w` mirrors `e`. */
const BLINK_E = { at: [18, 14], rows: ["mm", "oo", "mm"] };
/** @type {Record<"s" | "e" | "n" | "w", Grid | null>} */
export const BLINK_GRIDS = {
  s: { at: [13, 14], rows: ["mm..mm", "oo..oo", "mm..mm"] },
  e: BLINK_E,
  n: null,
  w: mirrorPaint(BLINK_E),
};

/** The seated keys (GAME-006): body and shirt `sit.<d>` and `type.<d>.1`. */
export const SEATED_KEYS = [
  ...["body", "shirt"].flatMap((l) =>
    DIRS.flatMap((d) => [`avatar.${l}.sit.${d}`, `avatar.${l}.type.${d}.1`]),
  ),
].sort();

/** The transition keys (GAME-011): body and shirt `trans.<d>`, one frame per direction (column 3 of the seated sheets). */
export const TRANS_KEYS = ["body", "shirt"].flatMap((l) =>
  DIRS.map((d) => `avatar.${l}.trans.${d}`),
);

/** The wave keys (SIM-090.2): body and shirt `wave.s.0/1`, front only. */
export const WAVE_KEYS = ["body", "shirt"].flatMap((l) =>
  [0, 1].map((f) => `avatar.${l}.wave.s.${f}`),
);

/** The seated wave keys (SIM-090.3): body and shirt `sitwave.s.0/1`, front seats only. */
export const SIT_WAVE_KEYS = ["body", "shirt"].flatMap((l) =>
  [0, 1].map((f) => `avatar.${l}.sitwave.s.${f}`),
);

/** The blink head keys (GAME-007), one per direction. */
export const BLINK_KEYS = DIRS.map((d) => `avatar.head.blink.${d}`);

/** Every MetroCity key of the atlas, in key order. */
export const METROCITY_KEYS = (() => {
  /** @type {string[]} */
  const keys = ["avatar.shadow", ...SEATED_KEYS, ...TRANS_KEYS, ...WAVE_KEYS, ...SIT_WAVE_KEYS];
  for (const l of ["body", "shirt"])
    for (const d of DIRS) {
      keys.push(`avatar.${l}.stand.${d}`);
      for (let i = 0; i < 4; i++) keys.push(`avatar.${l}.walk.${d}.${i}`);
    }
  keys.push(...BLINK_KEYS);
  for (const d of DIRS) keys.push(`avatar.head.${d}`);
  for (const s of HAIR_STYLE_IDS) for (const d of DIRS) keys.push(`avatar.hair.${s}.${d}`);
  return keys.sort();
})();

const [BX, BY, BW, BH] = HEAD_BOX;
/** Frames of the body and shirt sheets: column 0 = stand, 1..4 = walk.0..3; source frame per column. */
const FRAME_SRC = [STAND_SRC, ...WALK_SRC];
/** @param {number} frame @param {number} row @returns {[number, number, number, number]} */
const cellRect = (frame, row) => [frame * CELL, row * CELL, CELL, CELL];

/** @param {Grid} g */
const paintStep = (g) => ({ paint: { at: g.at, rows: g.rows, palette: PAINT_PALETTE } });
/** @param {Grid} g @returns {Grid} */
const skinGrid = (g) => ({ at: g.at, rows: skinRows(g.rows) });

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
    const blink = BLINK_GRIDS[d];
    head.push({
      at: [r * CELL, CELL],
      src: SOURCES.body,
      rect: cellRect(DIR_COLUMNS[d] + STAND_SRC, SKIN_ROW),
      steps: [
        { keepRects: [[BX, BY, BW, NECK_Y[d] - BY]] },
        { map: SKIN_MAP, strict: true },
        ...(blink ? [paintStep(blink)] : []),
      ],
    });
    HAIR_STYLE_IDS.forEach((style, s) => {
      const row = HAIR_ROWS[/** @type {keyof typeof HAIR_ROWS} */ (style)];
      const map =
        style <= 3
          ? HAIR_MAP
          : { ...HAIR_MAP, ...HAIR_ROW_MAP[/** @type {0 | 1 | 2 | 6} */ (row)] };
      hair.push({
        at: [r * CELL, s * CELL],
        src: SOURCES.hair,
        // The source `w` frame 0 of rows 3, 5 and 7 is a copy of `e` (BUG-043): cut `e` and mirror it.
        rect: cellRect(DIR_COLUMNS[d === "w" ? "e" : d] + STAND_SRC, row),
        steps: [
          { keepRects: [[BX, BY, BW, BH]] },
          { map, strict: true },
          ...(d === "w" ? [{ mirror: true }] : []),
        ],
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
  /** Steps of the sit cell (stand cell, legs cut, upper body lowered, sit legs painted). @param {"body" | "shirt"} layer @param {"s" | "e" | "n" | "w"} d */
  const seatedSteps = (layer, d) => [
    ...(layer === "body" ? [{ clear: [BX, BY, BW, NECK_Y[d] - BY] }] : []),
    ...LEG_CUT[d].map((c) => ({ clear: c })),
    { shift: { rect: [0, 0, CELL, CELL - SIT_DROP], dx: SIT_DX[d], dy: SIT_DROP } },
    { map: layer === "body" ? SKIN_MAP : SHIRT_MAP, strict: true },
    paintStep(layer === "body" ? skinGrid(SIT_GRIDS[d]) : SIT_GRIDS[d]),
  ];
  const sit = { body: [], shirt: [] };
  DIRS.forEach((d, r) => {
    for (const layer of /** @type {const} */ (["body", "shirt"])) {
      const src = layer === "body" ? SOURCES.body : SOURCES.outfit;
      const rect = cellRect(DIR_COLUMNS[d] + STAND_SRC, layer === "body" ? SKIN_ROW : 0);
      const typeGrid = TYPE_GRIDS[layer][d];
      const sitSteps = seatedSteps(layer, d);
      sit[layer].push({ at: [0, r * CELL], src, rect, steps: sitSteps });
      sit[layer].push({
        at: [CELL, r * CELL],
        src,
        rect,
        steps: [...sitSteps, paintStep(typeGrid)],
      });
      // Transition (GAME-011): the stand cell with the thigh band closed up and the upper part lowered (feet unchanged).
      sit[layer].push({
        at: [2 * CELL, r * CELL],
        src,
        rect,
        steps: [
          ...(layer === "body" ? [{ clear: [BX, BY, BW, NECK_Y[d] - BY] }] : []),
          { clear: TRANS_CUT[d] },
          { shift: { rect: [0, 0, CELL, TRANS_CUT[d][1]], dx: 0, dy: TRANS_DROP } },
          { map: layer === "body" ? SKIN_MAP : SHIRT_MAP, strict: true },
        ],
      });
    }
  });
  // Wave (SIM-090.2): the front stand cell with the raised arm painted; row 0 = body, row 1 = shirt, column = frame.
  const wave = [0, 1].flatMap((f) => [
    {
      at: [f * CELL, 0],
      src: SOURCES.body,
      rect: cellRect(DIR_COLUMNS.s + STAND_SRC, SKIN_ROW),
      steps: [
        { clear: [BX, BY, BW, NECK_Y.s - BY] },
        { map: SKIN_MAP, strict: true },
        paintStep(WAVE_GRIDS.body[f]),
      ],
    },
    {
      at: [f * CELL, CELL],
      src: SOURCES.outfit,
      rect: cellRect(DIR_COLUMNS.s + STAND_SRC, 0),
      steps: [{ map: SHIRT_MAP, strict: true }, paintStep(WAVE_GRIDS.shirt[f])],
    },
  ]);
  // Seated wave (SIM-090.3): the front sit cell with the raised arm painted; row 2 = body, row 3 = shirt, column = frame.
  const sitWave = [0, 1].flatMap((f) =>
    /** @type {const} */ (["body", "shirt"]).map((layer, i) => ({
      at: [f * CELL, (2 + i) * CELL],
      src: layer === "body" ? SOURCES.body : SOURCES.outfit,
      rect: cellRect(DIR_COLUMNS.s + STAND_SRC, layer === "body" ? SKIN_ROW : 0),
      steps: [...seatedSteps(layer, "s"), paintStep(SIT_WAVE_GRIDS[layer][f])],
    })),
  );
  const w = FRAME_SRC.length * CELL;
  return {
    "metrocity-wave.json": spec("metrocity-wave", [2 * CELL, 4 * CELL], [...wave, ...sitWave]),
    "metrocity-sit-body.json": spec("metrocity-sit-body", [3 * CELL, 4 * CELL], sit.body),
    "metrocity-sit-shirt.json": spec("metrocity-sit-shirt", [3 * CELL, 4 * CELL], sit.shirt),
    "metrocity-body.json": spec("metrocity-body", [w, 4 * CELL], body),
    "metrocity-head.json": spec("metrocity-head", [4 * CELL, 2 * CELL], head),
    "metrocity-shirt.json": spec("metrocity-shirt", [w, 4 * CELL], shirt),
    "metrocity-hair.json": spec("metrocity-hair", [4 * CELL, HAIR_STYLE_IDS.length * CELL], hair),
    "metrocity-shadow.json": spec("metrocity-shadow", [CELL, CELL], shadow),
  };
}

/** The `derived` source and the MetroCity sprite-map entries. */
export function spriteMapEntries() {
  const source = {
    files: Object.fromEntries(
      ["body", "head", "shirt", "hair", "shadow", "sit-body", "sit-shirt", "wave"].map((n) => [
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
    put(
      `avatar.head.blink.${d}`,
      "metrocity-head",
      [r * CELL + BX, CELL + BY, BW, NECK_Y[d] - BY],
      { anchor: [-BX, -BY] },
    );
    for (const [i, name] of ["sit", "type"].entries()) {
      const key = (/** @type {string} */ l) => `avatar.${l}.${name}.${d}${i === 1 ? ".1" : ""}`;
      const rect = [i * CELL, r * CELL, CELL, CELL];
      put(key("body"), "metrocity-sit-body", rect, {
        head: [BX + SIT_DX[d], BY + SIT_DROP],
        anchor: [0, SIT_LIFT[d]],
      });
      put(key("shirt"), "metrocity-sit-shirt", rect, { anchor: [0, SIT_LIFT[d]] });
    }
    const trans = (/** @type {string} */ l) => `avatar.${l}.trans.${d}`;
    const tRect = [2 * CELL, r * CELL, CELL, CELL];
    put(trans("body"), "metrocity-sit-body", tRect, {
      head: [BX, BY + TRANS_DROP],
      anchor: [0, TRANS_LIFT[d]],
    });
    put(trans("shirt"), "metrocity-sit-shirt", tRect, { anchor: [0, TRANS_LIFT[d]] });
    if (d === "s")
      for (const f of [0, 1]) {
        put(`avatar.body.wave.s.${f}`, "metrocity-wave", [f * CELL, 0, CELL, CELL], {
          head: [BX, BY],
        });
        put(`avatar.shirt.wave.s.${f}`, "metrocity-wave", [f * CELL, CELL, CELL, CELL]);
        const sitRect = (/** @type {number} */ row) => [f * CELL, row * CELL, CELL, CELL];
        put(`avatar.body.sitwave.s.${f}`, "metrocity-wave", sitRect(2), {
          head: [BX + SIT_DX.s, BY + SIT_DROP],
          anchor: [0, SIT_LIFT.s],
        });
        put(`avatar.shirt.sitwave.s.${f}`, "metrocity-wave", sitRect(3), {
          anchor: [0, SIT_LIFT.s],
        });
      }
    HAIR_STYLE_IDS.forEach((s, i) => {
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
