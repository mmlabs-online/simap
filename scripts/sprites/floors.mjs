// Code-drawn seasonal floor tiles (SIM-135): 13 Christmas / New Year 2027 tiles ported from the approved drafts in
// work/tickets/SIM-135/preview (xmas.js, ref.js), and the two Tết floors (SIM-255.1). Pure and deterministic, `fillRect` only, 32 x 32, fully opaque.
// Every colour is in the style guide section 3 table (SECTION3 in recolour.mjs). The 5 pastel floors are plain
// base + line tiles and live in FLOORS (placeholders.mjs).
import { fillRect } from "./raster.mjs";

/** @typedef {import("./raster.mjs").Img} Img */

/** @param {Img} img @param {number} x @param {number} y @param {string} c */
const dot = (img, x, y, c) => fillRect(img, x, y, 1, 1, c);

/** @param {Img} img @param {Array<[number, number]>} pts @param {string} c */
const dots = (img, pts, c) => pts.forEach(([x, y]) => dot(img, x, y, c));

/** @param {Img} img @param {number} cx @param {number} cy @param {string} c */
function flake(img, cx, cy, c) {
  fillRect(img, cx - 2, cy, 5, 1, c);
  fillRect(img, cx, cy - 2, 1, 5, c);
  dots(
    img,
    [
      [cx - 1, cy - 1],
      [cx + 1, cy - 1],
      [cx - 1, cy + 1],
      [cx + 1, cy + 1],
    ],
    c,
  );
}

/** @param {Img} img @param {number} cx @param {number} cy @param {string} c @param {string} [k] */
function star(img, cx, cy, c, k) {
  fillRect(img, cx - 1, cy, 3, 1, c);
  fillRect(img, cx, cy - 1, 1, 3, c);
  if (k) dot(img, cx, cy, k);
}

/** 3 x 5 font for the digits of "2027". */
const FONT = {
  0: ["111", "101", "101", "101", "111"],
  2: ["111", "001", "111", "100", "111"],
  7: ["111", "001", "010", "010", "010"],
};

/** @param {Img} img @param {string} s @param {number} x0 @param {number} y0 @param {string} c */
function digits(img, s, x0, y0, c) {
  [...s].forEach((d, i) =>
    FONT[/** @type {"0" | "2" | "7"} */ (d)].forEach((row, y) =>
      [...row].forEach((v, x) => {
        if (v === "1") dot(img, x0 + i * 4 + x, y0 + y, c);
      }),
    ),
  );
}

/** Char-map colours of the pixel-art tiles (ref.js). */
const C = {
  g: "#8fa98a",
  G: "#647f62",
  r: "#d64a52",
  R: "#a8343c",
  b: "#c98a4b",
  B: "#a86d36",
  k: "#3a2a20",
  w: "#ffffff",
  W: "#e9ecef",
  a: "#a9c2d4",
  A: "#7b9bb2",
  s: "#c9d3db",
  n: "#7fa0a8",
  N: "#5f8088",
  c: "#e8b8a0",
  i: "#fffaf2",
  // Tết: mai blossom yellows.
  y: "#f2c14e",
  Y: "#d4b46a",
  l: "#fff6d8",
};

/**
 * A background, an optional pre-pass, then char-map motifs placed at (x, y) with wrap-around at 32.
 * @param {Img} img @param {string} bg @param {Array<[string[], number, number]>} items @param {(img: Img) => void} [extra]
 */
function motifs(img, bg, items, extra) {
  fillRect(img, 0, 0, 32, 32, bg);
  if (extra) extra(img);
  for (const [m, ox, oy] of items) {
    m.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (Object.hasOwn(C, ch))
          dot(img, (ox + x) % 32, (oy + y) % 32, C[/** @type {keyof typeof C} */ (ch)]);
      }),
    );
  }
}

const HOLLY = [".g.....g.", "ggg...ggg", "gGgg.ggGg", ".gGgrgGg.", "..ggrrgg.", "....rR..."];
const PINE = ["..n..", ".nNn.", "n.N.n", ".nNn.", "..N.."];
const BOW = ["rr...rr", "rrr.rrr", ".rrRrr.", "..r.r..", ".r...r."];
const BERRY = ["r.", "rR"];
const FLAKE = ["...a...", ".a.a.a.", "..aAa..", "aaAAAaa", "..aAa..", ".a.a.a.", "...a..."];
const FLAKE_S = [".a.", "aAa", ".a."];
const FROST_PINE = ["..A..", ".aAa.", "a.A.a", ".aAa.", "a.A.a", "..A.."];
const SBERRY = ["s.", ".s"];
const D = {
  0: ["AAA", "A.A", "A.A", "A.A", "AAA"],
  2: ["AAA", "..A", "AAA", "A..", "AAA"],
  7: ["AAA", "..A", ".A.", ".A.", ".A."],
};
const Y2027 = [0, 1, 2, 3, 4].map((y) =>
  [..."2027"].map((d) => D[/** @type {"0" | "2" | "7"} */ (d)][y] + ".").join(""),
);
const GINGER = [
  "....rr...",
  "...rrrr.w",
  "..WWWWW..",
  "...bbb...",
  "..bkbkb..",
  "..cbbbc..",
  "bbbbibbbb",
  ".bbbrbbb.",
  "..bbibb..",
  "..bb.bb..",
  ".bbb.bbb.",
];

// Tết (SIM-255.1): a gold diamond for the red tiles, and mai flowers and petals for the cream floor.
const DIAMOND = [
  "....Y....",
  "...YyY...",
  "..Yy.yY..",
  ".Yy.l.yY.",
  "Yy.lyl.yY",
  ".Yy.l.yY.",
  "..Yy.yY..",
  "...YyY...",
  "....Y....",
];
const MAI = ["..lyy..", "..yyY..", "yyybyyy", "lybrbyY", ".yYbYy.", ".yy.yy.", ".YY.YY."];
const MAI_S = [".y.", "yby", ".Y."];
const PETAL = [".yy.", "yly.", "Yy.."];

/** key -> draw function of a 32 x 32 tile. @type {Record<string, (img: Img) => void>} */
export const SEASONAL_FLOORS = {
  "floor.xmas.plaid": (img) => {
    fillRect(img, 0, 0, 32, 32, "#d9837a");
    fillRect(img, 0, 10, 32, 6, "#7fae86");
    fillRect(img, 10, 0, 6, 32, "#7fae86");
    fillRect(img, 10, 10, 6, 6, "#5f9068");
    fillRect(img, 0, 25, 32, 1, "#f3e6d0");
    fillRect(img, 25, 0, 1, 32, "#f3e6d0");
    fillRect(img, 0, 4, 32, 1, "#c96f66");
    fillRect(img, 4, 0, 1, 32, "#c96f66");
  },
  "floor.xmas.snow": (img) => {
    fillRect(img, 0, 0, 32, 32, "#eef3f8");
    flake(img, 7, 8, "#c9d9ea");
    flake(img, 23, 22, "#c9d9ea");
    dots(
      img,
      [
        [20, 6],
        [5, 24],
        [14, 15],
        [28, 12],
        [11, 29],
      ],
      "#d8e4f0",
    );
    dots(
      img,
      [
        [16, 3],
        [2, 14],
        [26, 30],
      ],
      "#ffffff",
    );
  },
  "floor.xmas.candycane": (img) => {
    fillRect(img, 0, 0, 32, 32, "#f6efe6");
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) if ((x + y) % 16 < 5) dot(img, x, y, "#e58a80");
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) if ((x + y) % 16 === 7) dot(img, x, y, "#9cc4a2");
  },
  "floor.xmas.pine": (img) => {
    fillRect(img, 0, 0, 32, 32, "#b7d6b4");
    fillRect(img, 0, 15, 32, 1, "#a6c9a3");
    fillRect(img, 15, 0, 1, 32, "#a6c9a3");
    for (const [x, y, c] of [
      [5, 5, "#e86a5a"],
      [21, 7, "#f2c14e"],
      [9, 22, "#f2c14e"],
      [25, 24, "#5a7bd6"],
      [13, 12, "#ffffff"],
    ])
      fillRect(
        img,
        /** @type {number} */ (x),
        /** @type {number} */ (y),
        2,
        2,
        /** @type {string} */ (c),
      );
  },
  "floor.newyear.night": (img) => {
    fillRect(img, 0, 0, 32, 32, "#3e4f78");
    star(img, 6, 6, "#f2c14e", "#fff3c4");
    star(img, 22, 19, "#f2c14e", "#fff3c4");
    dots(
      img,
      [
        [17, 5],
        [4, 20],
        [27, 9],
        [12, 27],
        [29, 28],
        [13, 14],
      ],
      "#c6d0e6",
    );
  },
  "floor.newyear.confetti": (img) => {
    fillRect(img, 0, 0, 32, 32, "#f7efd9");
    // The draft's teal #14b8a6 is the State "mine" colour; floors use the chair highlight teal instead (A4).
    const teal = "#4fb3ac";
    [
      [3, 4, "#f2c14e"],
      [12, 2, "#e86a5a"],
      [22, 6, teal],
      [28, 15, "#5a7bd6"],
      [7, 13, "#e86a5a"],
      [17, 16, "#f2c14e"],
      [4, 25, "#5a7bd6"],
      [13, 27, teal],
      [24, 26, "#e86a5a"],
      [27, 2, "#f2c14e"],
    ].forEach(([x, y, c], i) =>
      fillRect(
        img,
        /** @type {number} */ (x),
        /** @type {number} */ (y),
        i % 2 ? 2 : 1,
        i % 2 ? 1 : 2,
        /** @type {string} */ (c),
      ),
    );
  },
  "floor.newyear.gold2027": (img) => {
    fillRect(img, 0, 0, 32, 32, "#f1dfae");
    fillRect(img, 0, 31, 32, 1, "#e3cc8f");
    fillRect(img, 31, 0, 1, 32, "#e3cc8f");
    digits(img, "2027", 8, 13, "#d4b46a");
    star(img, 4, 4, "#fff6d8");
    star(img, 27, 26, "#fff6d8");
  },
  "floor.xmas.holly": (img) =>
    motifs(img, "#faf6ee", [
      [HOLLY, 2, 3],
      [PINE, 21, 4],
      [BOW, 18, 20],
      [BERRY, 6, 22],
      [BERRY, 26, 14],
      [BERRY, 13, 14],
      [["r"], 29, 29],
    ]),
  "floor.xmas.holly.sparse": (img) =>
    motifs(img, "#faf6ee", [
      [HOLLY, 11, 11],
      [BERRY, 3, 4],
      [BERRY, 25, 24],
      [["r"], 27, 5],
      [["r"], 5, 27],
    ]),
  "floor.winter.frost": (img) =>
    motifs(img, "#f4f6f8", [
      [FLAKE, 3, 4],
      [FLAKE_S, 22, 22],
      [FROST_PINE, 21, 5],
      [SBERRY, 10, 24],
      [["s"], 28, 15],
      [["s"], 15, 16],
    ]),
  "floor.newyear.frost2027": (img) =>
    motifs(img, "#f4f6f8", [
      [Y2027, 8, 13],
      [FLAKE_S, 3, 3],
      [FLAKE_S, 26, 25],
      [["a"], 27, 6],
      [["s"], 5, 26],
      [["a"], 15, 22],
    ]),
  "floor.xmas.gingerbread": (img) =>
    motifs(img, "#fbf7f0", [
      [GINGER, 11, 10],
      [["B"], 4, 5],
      [["B"], 25, 4],
      [["r"], 7, 26],
      [["B"], 27, 24],
      [["r"], 24, 15],
      [["B"], 16, 28],
      [["r"], 3, 16],
    ]),
  "floor.xmas.gingerbread.house": (img) =>
    motifs(
      img,
      "#d29a62",
      [
        [["r"], 15, 15],
        [["w"], 7, 7],
        [["w"], 23, 23],
        [["r"], 23, 7],
        [["r"], 7, 23],
      ],
      (t) => {
        for (let x = 0; x < 32; x++) {
          const y = x % 4 < 2 ? 1 : 2;
          dot(t, x, y, "#ffffff");
          dot(t, x, y + 28, "#ffffff");
          dot(t, y, x, "#ffffff");
          dot(t, y + 28, x, "#ffffff");
        }
        fillRect(t, 0, 0, 32, 1, "#b98450");
        fillRect(t, 0, 0, 1, 32, "#b98450");
      },
    ),
  "floor.tet.red": (img) =>
    motifs(img, "#c96f66", [[DIAMOND, 11, 11]], (t) => {
      fillRect(t, 0, 0, 32, 1, "#d9837a");
      fillRect(t, 0, 0, 1, 32, "#d9837a");
      fillRect(t, 0, 31, 32, 1, "#a8343c");
      fillRect(t, 31, 0, 1, 32, "#a8343c");
      for (const [x, y] of [
        [3, 3],
        [27, 3],
        [3, 27],
        [27, 27],
      ])
        fillRect(t, x, y, 2, 2, "#d4b46a");
    }),
  "floor.tet.blossom": (img) =>
    motifs(img, "#fbf7f0", [
      [MAI, 4, 5],
      [MAI, 20, 19],
      [MAI_S, 23, 6],
      [MAI_S, 8, 24],
      [PETAL, 14, 12],
      [PETAL, 29, 14],
      [PETAL, 31, 30],
    ]),
};

/** Draws the seasonal tile of `key` into `img`; false when `key` is not one of them. @param {Img} img @param {string} key */
export function drawFloorTile(img, key) {
  if (!Object.hasOwn(SEASONAL_FLOORS, key)) return false;
  SEASONAL_FLOORS[key](img);
  return true;
}
