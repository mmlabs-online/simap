// Wardrobe generator (GAME-016; VIS-03, VIS-06, VIS-07). Single home of the wardrobe art constants: the starter outfits and
// caps cut from the MetroCity 2.0 sheets (`v2/`), the Claude-drawn glasses (D138) and the trimmed hair variants. Writes the derive
// files (assets/art/derive/wardrobe-*.json) and merges a separate `wardrobe` source and its entries into
// assets/art/sprite-map.json (never touches the `derived` source, which scripts/sprites/metrocity.mjs overwrites). Then run
// `pnpm sprites:derive` and `pnpm format`. Node built-ins only. CLI: `node scripts/sprites/wardrobe.mjs`.
// Measurements and choices: work/tickets/GAME-016 impl-log.md.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  BLINK_GRIDS,
  DIRS,
  DIR_COLUMNS,
  HAIR_STYLE_IDS,
  HEAD_BOX,
  LEG_CUT,
  PAINT_PALETTE,
  SIT_DROP,
  SIT_DX,
  SIT_GRIDS,
  SIT_LIFT,
  STAND_SRC,
  TRANS_CUT,
  TRANS_DROP,
  TRANS_LIFT,
  TYPE_GRIDS,
  WALK_SRC,
  deriveSpecs as metrocitySpecs,
  mirrorPaint,
} from "./metrocity.mjs";
import { AO_DAI, AO_DAI_FRAMES, AO_DAI_PANTS, HEADPIECES } from "./ao-dai.mjs";
import { ROOT } from "./pack.mjs";

const CELL = 32;
const [BX, BY, BW, BH] = HEAD_BOX;
const OUTLINE = "#2a3140";
const V2 = "assets/art/sources/metrocity/v2";
/** The MetroCity 2.0 sheets: bands of 32 px, each holding a hat in rows 1-16 and an outfit body below. */
export const V2_SOURCES = { suit: `${V2}/Suit.png`, suit1: `${V2}/Suit1.png` };

/** @param {Record<string, string[]>} groups @returns {Record<string, string>} */
const mapOf = (groups) =>
  Object.fromEntries(Object.entries(groups).flatMap(([to, froms]) => froms.map((f) => [f, to])));
/** @param {string[]} colours @returns {Record<string, string>} every colour maps to itself */
const same = (colours) => Object.fromEntries(colours.map((c) => [c, c]));

/** Rows 0-16 hold the hat of a band, the body starts at row 17: the hat part cleared keeps the whole body (all dirs, all frames). */
const HAT_PART = [[0, 0, CELL, 17]];
/** Rows 17 and below cleared: keeps only the hat part of a band. */
const BODY_PART = [0, 17, CELL, CELL - 17];

/**
 * Outfits cut from the body part of a band. `map` is the strict colour map (near-black edges to the outline, a recolourable
 * outfit maps its shirt shades to light/mid/dark); `paint` overrides the PAINT_PALETTE letters so the sit/type grids draw the
 * outfit's own legs (1-4), shoes (a-c) and sleeves (m).
 */
export const OUTFITS = {
  "uniform-red": {
    src: V2_SOURCES.suit,
    row: 1,
    hatClear: { s: HAT_PART, e: HAT_PART, n: HAT_PART, w: HAT_PART },
    map: {
      ...same(["#c02126", "#38080a", "#881519", "#ffbb0f", "#e12329", "#2e2e2e"]),
      "#000000": OUTLINE,
      "#111111": OUTLINE,
    },
    paint: {
      1: "#2e2e2e",
      2: "#2e2e2e",
      3: OUTLINE,
      4: OUTLINE,
      a: "#2e2e2e",
      b: OUTLINE,
      c: "#2e2e2e",
      m: "#c02126",
    },
  },
  "uniform-orange": {
    src: V2_SOURCES.suit,
    row: 3,
    hatClear: { s: HAT_PART, e: HAT_PART, n: HAT_PART, w: HAT_PART },
    map: {
      ...same([
        "#f67d20",
        "#56110e",
        "#8b1a16",
        "#114978",
        "#071c2e",
        "#e8741b",
        "#a91d18",
        "#353535",
        "#e1721d",
        "#592700",
        "#e87218",
        "#0f406a",
        "#595959",
        "#741713",
        "#ff8b31",
      ]),
      "#000000": OUTLINE,
      "#0b100c": OUTLINE,
      "#1a1a1a": OUTLINE,
    },
    paint: {
      1: "#114978",
      2: "#0f406a",
      3: "#071c2e",
      4: OUTLINE,
      a: "#353535",
      b: OUTLINE,
      c: "#595959",
      m: "#f67d20",
    },
  },
  casual: {
    src: V2_SOURCES.suit1,
    row: 0,
    hatClear: { s: HAT_PART, e: HAT_PART, n: HAT_PART, w: HAT_PART },
    map: {
      ...mapOf({ light: ["#ededed"], mid: ["#c2c2c2"], dark: ["#676767"] }),
      ...same(["#181818", "#343434", "#454545", "#3f3e3e"]),
      "#000000": OUTLINE,
      "#595959": OUTLINE,
    },
    paint: {
      1: "#454545",
      2: "#343434",
      3: "#181818",
      4: OUTLINE,
      a: "#343434",
      b: OUTLINE,
      c: "#454545",
    },
  },
};

/** The hat of a band: `box` per direction is the cut rect (default HEAD_BOX; the `e` visor reaches 3 px right of it). Only s, e, n are cut: `w` is the mirrored `e` frame (VIS-07, A8). */
const WIDE_E = [BX, BY, 19, BH];
export const HATS = {
  "peaked-cap": {
    src: V2_SOURCES.suit,
    row: 0,
    box: { s: HEAD_BOX, e: WIDE_E, n: HEAD_BOX },
    map: same(["#343d5a", "#49557e", "#111528", "#23294d", "#fac14d", "#ffd683"]),
  },
  "baseball-cap": {
    src: V2_SOURCES.suit,
    row: 3,
    box: { s: HEAD_BOX, e: WIDE_E, n: HEAD_BOX },
    map: same(["#ff8b31", "#592700", "#f47b1e", "#e1721d", "#9c2912", "#ed4320", "#d73c1c"]),
  },
};
export const HAT_DIRS = /** @type {const} */ (["s", "e", "n"]);

/** Fixed colours of the glasses: frame, dark lens, lens glint. */
export const FACE_PALETTE = { o: "#3a4258", k: "#1c2230", h: "#7f8fb0" };
/** @typedef {{ at: [number, number], rows: string[] }} Grid */
/** Glasses paint grids in cell coordinates over a cleared cell (eyes: s x13-14 and x17-18, e x18-19, rows 14-16; BLINK_GRIDS). `w` is `e` mirrored. */
/** @type {Record<string, Record<"s" | "e" | "n", Grid>>} */
export const GLASSES = {
  glasses: {
    s: { at: [11, 14], rows: ["oooooooooo", ".o..oo..o.", ".o..oo..o."] },
    e: { at: [13, 14], rows: ["oooooooo", "....o..o", "....o..o"] },
    n: { at: [9, 13], rows: ["oo..........oo"] },
  },
  sunglasses: {
    s: { at: [11, 14], rows: ["oooooooooo", ".ohkoohko.", ".okkookko."] },
    e: { at: [13, 14], rows: ["oooooooo", "....ohko", "....okko"] },
    n: { at: [9, 13], rows: ["oo..........oo"] },
  },
};

/**
 * Trimmed hair (brimmed caps): per direction, one-column rects `[x, y, 1, h]` in cell coordinates clearing the hair from the
 * top of the hair box down to the column's hat top; all styles share them (A3). One run of columns per rect = the lower of the two caps' top rows there (a cap without pixels in a column counts with its overall top); `w` from the mirrored `e` frame at dx 5. A test recomputes them from the derived hat sheet.
 * @type {Record<"s" | "e" | "n" | "w", [number, number, number, number][]>}
 */
export const TRIM_CUT = {
  s: [
    [8, 1, 1, 3],
    [9, 1, 1, 6],
    [10, 1, 1, 4],
    [11, 1, 2, 3],
    [13, 1, 6, 2],
    [19, 1, 2, 3],
    [21, 1, 1, 4],
    [22, 1, 1, 6],
    [23, 1, 1, 3],
  ],
  e: [
    [8, 1, 1, 5],
    [9, 1, 1, 7],
    [10, 1, 1, 5],
    [11, 1, 2, 4],
    [13, 1, 6, 3],
    [19, 1, 2, 4],
    [21, 1, 1, 5],
    [22, 1, 1, 7],
    [23, 1, 1, 8],
  ],
  n: [
    [8, 1, 1, 4],
    [9, 1, 1, 6],
    [10, 1, 1, 4],
    [11, 1, 2, 3],
    [13, 1, 6, 2],
    [19, 1, 2, 3],
    [21, 1, 1, 4],
    [22, 1, 1, 6],
    [23, 1, 1, 4],
  ],
  w: [
    [8, 1, 1, 8],
    [9, 1, 1, 7],
    [10, 1, 1, 5],
    [11, 1, 2, 4],
    [13, 1, 6, 3],
    [19, 1, 2, 4],
    [21, 1, 1, 5],
    [22, 1, 1, 7],
    [23, 1, 1, 5],
  ],
};
/** Optional per style and direction grids painted after the cut (index letters and `o` only). @type {Record<number, Partial<Record<"s" | "e" | "n" | "w", Grid>>>} */
export const TRIM_GRIDS = {};

const OUTFIT_COLUMNS = ["stand", "walk.0", "walk.1", "walk.2", "walk.3", "sit", "type.1", "trans"];
const SIT_PAINT = (/** @type {string} */ id) => ({
  ...PAINT_PALETTE,
  ...OUTFITS[/** @type {keyof typeof OUTFITS} */ (id)].paint,
});

/** Key prefixes of the outfit sheet, four rows (DIRS) each: the MetroCity outfits, the áo dài, then the áo dài trousers. */
const OUTFIT_PREFIXES = [
  ...[...Object.keys(OUTFITS), ...Object.keys(AO_DAI)].map((id) => `avatar.top.${id}`),
  ...AO_DAI_PANTS.map((id) => `avatar.pants.${id}`),
];

/** Every wardrobe key of the atlas, sorted (mirrors itemKeys of src/lib/sprites/wardrobe.ts plus the trim keys). */
export const WARDROBE_KEYS = (() => {
  /** @type {string[]} */
  const keys = [];
  for (const p of OUTFIT_PREFIXES)
    for (const d of DIRS) {
      keys.push(`${p}.stand.${d}`, `${p}.sit.${d}`);
      for (let i = 0; i < 4; i++) keys.push(`${p}.walk.${d}.${i}`);
      keys.push(`${p}.type.${d}.1`, `${p}.trans.${d}`);
    }
  for (const id of [...Object.keys(HATS), ...Object.keys(HEADPIECES)])
    for (const d of HAT_DIRS) keys.push(`avatar.headwear.${id}.${d}`);
  for (const id of Object.keys(GLASSES)) for (const d of DIRS) keys.push(`avatar.face.${id}.${d}`);
  for (const s of HAIR_STYLE_IDS) for (const d of DIRS) keys.push(`avatar.hair.${s}.trim.${d}`);
  return keys.sort();
})();

/** Colours each item may hold besides the outline and the index colours (recolourable outfits). */
export const ITEM_COLOURS = Object.fromEntries([
  ...Object.entries(OUTFITS).map(([id, o]) => [
    id,
    [...new Set([...Object.values(o.map), ...Object.values(o.paint)])]
      .filter((c) => c.startsWith("#") && c !== OUTLINE)
      .sort(),
  ]),
  ...Object.entries(HATS).map(([id, h]) => [id, [...new Set(Object.values(h.map))].sort()]),
  ...Object.keys(GLASSES).map((id) => [id, Object.values(FACE_PALETTE).sort()]),
  ...[
    ...Object.entries(AO_DAI),
    ...Object.entries(HEADPIECES).map(([id, h]) => /** @type {const} */ ([id, h.palette])),
  ].map(([id, palette]) => [
    id,
    [...new Set(Object.values(palette))].filter((c) => c.startsWith("#") && c !== OUTLINE).sort(),
  ]),
]);

/** @param {string} sheet @param {[number, number]} size @param {any[]} cells */
const spec = (sheet, size, cells) => ({
  out: { sheet: `assets/art/derived/${sheet}.png`, size },
  cells,
});
/** @param {Grid} g @param {Record<string, string>} palette */
const paintStep = (g, palette) => ({ paint: { at: g.at, rows: g.rows, palette } });
/** @param {number} frame @param {number} row @returns {[number, number, number, number]} */
const cellRect = (frame, row) => [frame * CELL, row * CELL, CELL, CELL];

/** The derive specs, `{ "<name>.json": spec }`. */
export function deriveSpecs() {
  const outfits = [];
  const hats = [];
  const face = [];
  const frameSrc = [STAND_SRC, ...WALK_SRC];
  Object.entries(OUTFITS).forEach(([id, o], n) => {
    DIRS.forEach((d, r) => {
      const y = (n * 4 + r) * CELL;
      const clearHat = o.hatClear[d].map((c) => ({ clear: c }));
      const map = { map: o.map, strict: true };
      frameSrc.forEach((src, i) => {
        outfits.push({
          at: [i * CELL, y],
          src: o.src,
          rect: cellRect(DIR_COLUMNS[d] + src, o.row),
          steps: [...clearHat, map],
        });
      });
      const rect = cellRect(DIR_COLUMNS[d] + STAND_SRC, o.row);
      const palette = SIT_PAINT(id);
      const sitSteps = [
        ...clearHat,
        ...LEG_CUT[d].map((c) => ({ clear: c })),
        { shift: { rect: [0, 0, CELL, CELL - SIT_DROP], dx: SIT_DX[d], dy: SIT_DROP } },
        map,
        paintStep(SIT_GRIDS[d], palette),
      ];
      outfits.push({ at: [5 * CELL, y], src: o.src, rect, steps: sitSteps });
      outfits.push({
        at: [6 * CELL, y],
        src: o.src,
        rect,
        steps: [...sitSteps, paintStep(TYPE_GRIDS.shirt[d], palette)],
      });
      outfits.push({
        at: [7 * CELL, y],
        src: o.src,
        rect,
        steps: [
          ...clearHat,
          { clear: TRANS_CUT[d] },
          { shift: { rect: [0, 0, CELL, TRANS_CUT[d][1]], dx: 0, dy: TRANS_DROP } },
          map,
        ],
      });
    });
  });
  /** A cell drawn from nothing. @param {number} x @param {number} y @param {Grid} g @param {Record<string, string>} palette */
  const drawn = (x, y, g, palette) => ({
    at: [x, y],
    src: V2_SOURCES.suit,
    rect: [0, 0, CELL, CELL],
    steps: [{ clear: [0, 0, CELL, CELL] }, paintStep(g, palette)],
  });
  /** @param {string} prefix @param {(rows: string[]) => string[]} pick @param {Record<string, string>} palette */
  const aoDai = (prefix, pick, palette) =>
    DIRS.forEach((d, r) =>
      AO_DAI_FRAMES[d].forEach((g, i) => {
        const y = (OUTFIT_PREFIXES.indexOf(prefix) * 4 + r) * CELL;
        outfits.push(drawn(i * CELL, y, { at: g.at, rows: pick(g.rows) }, palette));
      }),
    );
  for (const [id, palette] of Object.entries(AO_DAI)) {
    const split = AO_DAI_PANTS.includes(id);
    aoDai(
      `avatar.top.${id}`,
      (rows) => (split ? rows.map((r) => r.replace(/w/g, ".")) : rows),
      palette,
    );
    if (split)
      aoDai(`avatar.pants.${id}`, (rows) => rows.map((r) => r.replace(/[^w]/g, ".")), palette);
  }
  Object.entries(HATS).forEach(([, h], n) => {
    HAT_DIRS.forEach((d, r) => {
      hats.push({
        at: [r * CELL, n * CELL],
        src: h.src,
        rect: cellRect(DIR_COLUMNS[d] + STAND_SRC, h.row),
        steps: [{ clear: BODY_PART }, { keepRects: [h.box[d]] }, { map: h.map, strict: true }],
      });
    });
  });
  Object.values(HEADPIECES).forEach((h, n) => {
    const y = (Object.keys(HATS).length + n) * CELL;
    HAT_DIRS.forEach((d, r) => hats.push(drawn(r * CELL, y, h[d], h.palette)));
  });
  Object.values(GLASSES).forEach((g, n) => {
    /** @type {Record<string, Grid>} */
    const grids = { ...g, w: mirrorPaint(g.e) };
    DIRS.forEach((d, r) => {
      face.push({
        at: [r * CELL, n * CELL],
        src: V2_SOURCES.suit,
        rect: [0, 0, CELL, CELL],
        steps: [{ clear: [0, 0, CELL, CELL] }, paintStep(grids[d], FACE_PALETTE)],
      });
    });
  });
  const trim = [];
  const hair = /** @type {any[]} */ (metrocitySpecs()["metrocity-hair.json"].cells);
  for (const c of hair) {
    const d = DIRS[c.at[0] / CELL];
    const style = HAIR_STYLE_IDS[c.at[1] / CELL];
    const grid = TRIM_GRIDS[style]?.[d];
    trim.push({
      ...c,
      steps: [
        ...c.steps,
        ...TRIM_CUT[d].map((r) => ({ clear: r })),
        ...(grid ? [paintStep(grid, PAINT_PALETTE)] : []),
      ],
    });
  }
  return {
    "wardrobe-outfits.json": spec(
      "wardrobe-outfits",
      [OUTFIT_COLUMNS.length * CELL, OUTFIT_PREFIXES.length * 4 * CELL],
      outfits,
    ),
    "wardrobe-headwear.json": spec(
      "wardrobe-headwear",
      [HAT_DIRS.length * CELL, (Object.keys(HATS).length + Object.keys(HEADPIECES).length) * CELL],
      hats,
    ),
    "wardrobe-face.json": spec(
      "wardrobe-face",
      [4 * CELL, Object.keys(GLASSES).length * CELL],
      face,
    ),
    "wardrobe-hair-trim.json": spec(
      "wardrobe-hair-trim",
      [4 * CELL, HAIR_STYLE_IDS.length * CELL],
      trim,
    ),
  };
}

/** The `wardrobe` source and the wardrobe sprite-map entries. */
export function spriteMapEntries() {
  const source = {
    files: Object.fromEntries(
      ["outfits", "headwear", "face", "hair-trim"].map((n) => [
        `wardrobe-${n}`,
        `assets/art/derived/wardrobe-${n}.png`,
      ]),
    ),
    tile: 32,
    pack: "MetroCity 2.0 outfits and caps (CC0) and in-house áo dài, headpieces, glasses and hair trim",
  };
  /** @type {Record<string, any>} */
  const sprites = {};
  /** @param {string} key @param {string} sheet @param {number[]} rect @param {object} [extra] */
  const put = (key, sheet, rect, extra = {}) => {
    sprites[key] = { source: "wardrobe", sheet, rect, scale: 1, tiles: [1, 1], ...extra };
  };
  OUTFIT_PREFIXES.forEach((prefix, n) => {
    DIRS.forEach((d, r) => {
      const y = (n * 4 + r) * CELL;
      const name = (/** @type {number} */ i) =>
        i === 0 ? `stand.${d}` : i <= 4 ? `walk.${d}.${i - 1}` : ["sit", "type", "trans"][i - 5];
      for (let i = 0; i < OUTFIT_COLUMNS.length; i++) {
        const rect = [i * CELL, y, CELL, CELL];
        const key = `${prefix}.`;
        if (i <= 4) put(`${key}${name(i)}`, "wardrobe-outfits", rect);
        else if (i === 5)
          put(`${key}sit.${d}`, "wardrobe-outfits", rect, { anchor: [0, SIT_LIFT[d]] });
        else if (i === 6)
          put(`${key}type.${d}.1`, "wardrobe-outfits", rect, { anchor: [0, SIT_LIFT[d]] });
        else put(`${key}trans.${d}`, "wardrobe-outfits", rect, { anchor: [0, TRANS_LIFT[d]] });
      }
    });
  });
  /** @type {[string, Record<"s" | "e" | "n", number[]>][]} */
  const headwear = [
    ...Object.entries(HATS).map(([id, h]) => /** @type {const} */ ([id, h.box])),
    ...Object.keys(HEADPIECES).map(
      (id) => /** @type {const} */ ([id, { s: HEAD_BOX, e: HEAD_BOX, n: HEAD_BOX }]),
    ),
  ].map(([id, box]) => [id, box]);
  headwear.forEach(([id, box], n) => {
    HAT_DIRS.forEach((d, r) => {
      const [, , w, hh] = box[d];
      put(
        `avatar.headwear.${id}.${d}`,
        "wardrobe-headwear",
        [r * CELL + BX, n * CELL + BY, w, hh],
        {
          anchor: [-BX, -BY],
        },
      );
    });
  });
  Object.keys(GLASSES).forEach((id, n) => {
    DIRS.forEach((d, r) => {
      put(`avatar.face.${id}.${d}`, "wardrobe-face", [r * CELL + BX, n * CELL + BY, BW, BH], {
        anchor: [-BX, -BY],
      });
    });
  });
  HAIR_STYLE_IDS.forEach((s, i) => {
    DIRS.forEach((d, r) => {
      put(
        `avatar.hair.${s}.trim.${d}`,
        "wardrobe-hair-trim",
        [r * CELL + BX, i * CELL + BY, BW, BH],
        {
          anchor: [-BX, -BY],
        },
      );
    });
  });
  return { source, sprites };
}

const DOC =
  "wardrobe = outfits, caps, glasses and hair trim of the starter wardrobe (GAME-016), generated by scripts/sprites/wardrobe.mjs from assets/art/derive/wardrobe-*.json. Head-anchored frames use [-bx, -by] of the head box (the pack negates them).";

function main() {
  const specs = deriveSpecs();
  for (const [name, s] of Object.entries(specs))
    writeFileSync(join(ROOT, "assets/art/derive", name), `${JSON.stringify(s)}\n`);
  const path = join(ROOT, "assets/art/sprite-map.json");
  const map = JSON.parse(readFileSync(path, "utf8"));
  const { source, sprites } = spriteMapEntries();
  map.sources.wardrobe = source;
  if (!map._doc.includes(DOC)) map._doc.push(DOC);
  map.sprites = { ...map.sprites, ...sprites };
  writeFileSync(path, `${JSON.stringify(map)}\n`);
  console.log(
    `wardrobe: ${Object.keys(specs).length} derive files, ${Object.keys(sprites).length} sprites`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
