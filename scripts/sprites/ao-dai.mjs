// Tết clothing art (GAME-057; VIS-06 *Tết clothing*, D251): pixel grids of the áo dài outfits and the khăn đóng and mấn
// headpieces, drawn by Claude (D138). wardrobe.mjs turns them into derive cells, sprite-map entries and frames.
// Letters: o outline; l m d tunic light, mid, dark; g trim; k cuff; y c blossom petal and centre; h hem (the men's cut ends
// above it); w trousers; `.` empty (skin, hands and head show through from the layers below). `w` = `e` mirrored.
const OUTLINE = "#2a3140";

/** @typedef {{ at: [number, number], rows: string[] }} Grid */

// Upper body of the still poses, collar to waist; the seated and half-crouch frames lower it.
const TORSO = {
  s: [
    "..olmgllgmlo..",
    ".ollllmgglllo.",
    ".olllllllgllo.",
    "ollolylllmollo",
    "okkoycyllmokko",
    "...olylllmo...",
    "...olllllmo...",
  ],
  e: [
    "..ollgo......",
    "..olllo......",
    ".oollolo.....",
    ".ookkolo.....",
    ".oo..olo.....",
    ".oloollo.....",
  ],
  n: [
    "..olmmmmmmlo..",
    ".ollllllllllo.",
    ".olllllllllmo.",
    "ollollllllollo",
    "okkolllllmokko",
    "...olllllmo...",
    "...ollmmlmo...",
  ],
};
/** First column of every still grid. */
const X = { s: 9, e: 11, n: 9 };
/** First row of TORSO in the stand cell. */
const Y = { s: 18, e: 19, n: 18 };

const STAND_LEGS = {
  s: [
    "...ommllmdo...",
    "..owlllllmwo..",
    "..owllyllmwo..",
    "..owhhhhhhwo..",
    "...owwoowwo...",
    "....oo..oo....",
  ],
  e: [
    "..ollmo......",
    ".olwwllo.....",
    ".olwwlyo.....",
    ".ohwwhho.....",
    "..owwwo......",
    "...ooo.......",
  ],
};
const SIT_LEGS = {
  s: ["...olllllmo...", "...ollyllmo...", "...ohhhhhho...", "...owwoowwo..."],
  e: ["..ollllllllo.", "..omwwwwwllo.", "........ohho.", "........owwwo"],
  n: ["...olllllmo...", "...olllllmo...", "...ohhhhhho...", "...oooooooo..."],
};
const TRANS_LEGS = {
  s: ["...ommllmdo...", "..owllyllmwo..", "..owhhhhhhwo..", "....oo..oo...."],
  e: ["..ollmo......", ".olwwlyo.....", ".ohwwhho.....", "...ooo......."],
};

const SKIRT = [
  "...olllllmo...",
  "...ommllmdo...",
  "..owlllllmwo..",
  "..owllyllmwo..",
  "..owhhhhhhwo..",
];
const COLLAR_S = ["..olmgllgmlo..", ".ollllmgglllo."];
const COLLAR_N = ["..olmmmmmmlo..", ".ollllllllllo."];
/** The one foot on the ground below the hem, left to right. */
const FOOT = [
  ["...owwo.......", "....oo........"],
  ["....owwo......", ".....oo......."],
  ["......owwo....", ".......oo....."],
  [".......owwo...", "........oo...."],
];

const WALK = {
  /** x 9, y 17 */
  s: [
    [".olllllllgllo.", ".olllyllmokko.", ".okoycyllo....", "...olylllmo...", ...SKIRT, ...FOOT[0]],
    [".ollllllmokko.", ".okolyllmo....", "...oycyllmo...", "...olylllmo...", ...SKIRT, ...FOOT[0]],
    [".olllllllgllo.", ".okkolylllllo.", "....oycylloko.", "...ollyllmo...", ...SKIRT, ...FOOT[3]],
    [".okkollllgllo.", "....olylllmko.", "...olycylmo...", "...ollyllmo...", ...SKIRT, ...FOOT[3]],
  ].map((r) => [...COLLAR_S, ...r]),
  /** x 9, y 17 */
  n: [
    [".olllllllllmo.", ".olllllllllmo.", ".okollllmokko.", "...ollllmo....", ...SKIRT, ...FOOT[0]],
    [".ollllllllollo", ".okkollllmokko", "...olllllmo...", "...olllllmo...", ...SKIRT, ...FOOT[1]],
    [".olllllllllmo.", ".olllllllllmo.", ".okkollllmoko.", "....ollllmo...", ...SKIRT, ...FOOT[3]],
    ["ollollllllllo.", "okkollllllkko.", "...olllllmo...", "...olllllmo...", ...SKIRT, ...FOOT[2]],
  ].map((r) => [...COLLAR_N, ...r]),
  /** x 8, y 18: the front and back panels fly apart over the trousers. */
  e: [
    [
      ".....ollgo......",
      "....olllllmo....",
      "...olllllllko...",
      "...olllllo......",
      "....ollllo......",
      "....ollmmo......",
      "....olllllo.....",
      "...ollwwwlllo...",
      "..olmwwowwlylo..",
      "..ohhwo...ohhho.",
      "....oo..........",
    ],
    [
      ".....ollgllo....",
      "...ollllllllko..",
      "..okolllllo.....",
      "....ollllo......",
      "....olllllo.....",
      "....ollmmmo.....",
      "...olllllllo....",
      "..ollwwwwwlylo..",
      ".ohhwwwo.ohhho..",
      "..owwo..........",
      "...oo...........",
    ],
    [
      ".....ollglo.....",
      ".....ollllllo...",
      "....ollllllk....",
      "...okllllo......",
      "......olllo.....",
      "....olllmmo.....",
      "....olllllo.....",
      "...ollwwlllo....",
      "..olmwwoowwlyo..",
      "..ohhwo..owhho..",
      "...oo.....oo....",
    ],
    [
      ".....ollgllo....",
      "....ollllllk....",
      "...ollllllo.....",
      "..okllllllo.....",
      ".....ollllo.....",
      "....olllmmo.....",
      "...ollllllllo...",
      ".ollwwwwwwlylo..",
      "..ohhwwoowwhho..",
      "...oo.....ooo...",
    ],
  ],
};

/** @param {Grid} g @returns {Grid} */
const mirror = (g) => ({
  at: [32 - g.at[0] - g.rows[0].length, g.at[1]],
  rows: g.rows.map((r) => [...r].reverse().join("")),
});
/** The back has no blossom. @param {string[]} rows */
const plain = (rows) => rows.map((r) => r.replace(/[yc]/g, "l"));

/** Frames of a direction in OUTFIT_COLUMNS order: stand, walk 0-3, sit, type 1, trans. @param {"s" | "e" | "n"} d @returns {Grid[]} */
function frames(d) {
  const back = (/** @type {string[]} */ rows) => (d === "n" ? plain(rows) : rows);
  const legs = d === "e" ? "e" : "s";
  /** @param {number} drop @param {string[]} below @returns {Grid} */
  const still = (drop, below) => ({ at: [X[d], Y[d] + drop], rows: back([...TORSO[d], ...below]) });
  const sit = still(3, SIT_LEGS[d]);
  // Typing moves the hands of the body layer; from the side the front edge opens for the wrist.
  const type =
    d === "e" ? { ...sit, rows: sit.rows.map((r, i) => (i === 5 ? ".olooll......" : r)) } : sit;
  return [
    still(0, STAND_LEGS[legs]),
    ...WALK[d].map((rows) => ({
      at: /** @type {[number, number]} */ (d === "e" ? [8, 18] : [9, 17]),
      rows: back(rows),
    })),
    sit,
    type,
    still(2, TRANS_LEGS[legs]),
  ];
}

const E = frames("e");
/** @type {Record<"s" | "e" | "n" | "w", Grid[]>} */
export const AO_DAI_FRAMES = { s: frames("s"), e: E, n: frames("n"), w: E.map(mirror) };

const WHITE = "#f7f2e8";
const GOLD = "#f2c14e";
/**
 * Palettes per outfit. `ao-dai-colour` keeps its tunic in the index colours (the member's shirt colour) and has its trousers
 * in their own `avatar.pants.<id>` frames in the index colours (the member's pants colour).
 */
export const AO_DAI = {
  "ao-dai-red": {
    o: OUTLINE,
    l: "#d9363e",
    m: "#b8262f",
    d: "#8f1b26",
    g: GOLD,
    k: GOLD,
    y: "#ffd966",
    c: "#fff6d8",
    h: GOLD,
    w: WHITE,
  },
  "ao-dai-men": {
    o: OUTLINE,
    l: "#3f62b0",
    m: "#304c8c",
    d: "#243a6e",
    g: GOLD,
    k: "#304c8c",
    y: "#d4b46a",
    c: "#3f62b0",
    h: WHITE,
    w: WHITE,
  },
  "ao-dai-colour": {
    o: OUTLINE,
    l: "light",
    m: "mid",
    d: "dark",
    g: "#fff6d8",
    k: "#fff6d8",
    y: "#fff6d8",
    c: GOLD,
    h: "#fff6d8",
    w: "light",
  },
};
/** The outfits whose trousers are separate frames in the member's pants colour. */
export const AO_DAI_PANTS = ["ao-dai-colour"];

/** Headpieces: rings around the hair (hair mode `full`), in the head box from `[8, y]`; `w` is the mirrored `e` frame. */
/** @type {Record<string, { palette: Record<string, string>, s: Grid, e: Grid, n: Grid }>} */
export const HEADPIECES = {
  "khan-dong": {
    palette: { o: OUTLINE, a: "#304c8c", b: "#4a70c4" },
    s: {
      at: [8, 5],
      rows: [
        "...oooooooooo...",
        "..oaaaaaaaaaao..",
        ".oabbbbbbbbbbao.",
        "oaabaaaaaaaabaao",
        "oabboooooooobbao",
        "oabo........obao",
        ".oo..........oo.",
      ],
    },
    e: {
      at: [8, 4],
      rows: [
        ".......ooooo....",
        ".....ooaaaaao...",
        "....oabbbbbao...",
        "...oabbaaaao....",
        "..oabbaoooo.....",
        ".oabbao.........",
        ".oabao..........",
        ".oaao...........",
        "..oo............",
      ],
    },
    n: {
      at: [8, 6],
      rows: [
        "...oooooooooo...",
        ".ooaaaaaaaaaaoo.",
        "oaabbbbbbbbbbaao",
        "oabbaaaaaaaabbao",
        "oaabbbbbbbbbbaao",
        ".ooaaaaaaaaaaoo.",
        "...oooooooooo...",
      ],
    },
  },
  "khan-man": {
    palette: { o: OUTLINE, a: "#d9363e", g: GOLD },
    s: {
      at: [8, 1],
      rows: [
        "....oooooooo....",
        "..ooaaaaaaaaoo..",
        ".oaaggggggggaao.",
        "oaagaaaaaaaagaao",
        "oagaaggggggaagao",
        "oagagoooooogagao",
        "oagao......oagao",
        "oaao........oaao",
        ".oo..........oo.",
      ],
    },
    e: {
      at: [8, 1],
      rows: [
        "........ooooo...",
        "......ooaaaaao..",
        ".....oaagggaao..",
        "....oaggaaggao..",
        "...oagaaggaao...",
        "..oagaggoooo....",
        ".oagagoo........",
        ".oagago.........",
        ".oagao..........",
        ".oaao...........",
        "..oo............",
      ],
    },
    n: {
      at: [8, 1],
      rows: [
        "....oooooooo....",
        "..ooaaaaaaaaoo..",
        ".oaaggggggggaao.",
        "oaagaaaaaaaagaao",
        "oagaaggggggaagao",
        "oagaggaaaaggagao",
        "oaagaaaaaaaagaao",
        ".oaaggggggggaao.",
        "..ooaaaaaaaaoo..",
        "....oooooooo....",
      ],
    },
  },
};
