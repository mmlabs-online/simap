// The Tết bamboo bench scene item (SIM-300, LAY-07 *Scene items*): a yellow wall with two staggered red couplet
// scrolls, a round mirror and a large mai tree with red paper lanterns, and in front of it a bamboo bench with a woven
// mat, bánh chưng at one end, a tray at the other and white pebbles below. The canvas is 96 x 128: the backdrop
// overhangs above the footprint (rows 0 to 63) and the bench fills the front tile row (96 to 127), where three
// characters sit (they are drawn over the sprite). Original code-drawn pixel art in the Tết palette of tet.mjs; the
// scrolls carry abstract strokes, never readable characters. Run `node scripts/sprites/tet-bench.mjs [--export]`:
// writes a review sheet to .cache/sprites/tet-bench-preview.png, and with --export
// assets/art/export/scene.tet.bench.png.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodePng } from "./png.mjs";
import { blit, create, fillRect, outline, scaleNearest } from "./raster.mjs";
import { layer } from "./tet-scene.mjs";
import { C, canvas, paintBranch } from "./tet.mjs";

const W = 96;
const H = 128;

/** The wall's own butter yellow (style guide section 3): paler than the mai petals, so the blossoms stand out. */
const WALL = "#f7da7e";

/** @typedef {ReturnType<typeof import("./tet.mjs").canvas>} Canvas */

/** The yellow wall, with a slim wooden cap. It stays plain where the three heads are (rows 86 to 111). */
function wall(/** @type {Canvas} */ k) {
  k.rect(2, 17, 92, 97, WALL);
  // Light from the top left, shade down the right edge and along the foot.
  k.rect(2, 17, 1, 97, C.maiLight);
  k.rect(92, 17, 2, 97, C.goldDark);
  k.rect(1, 13, 94, 4, C.wood);
  k.rect(1, 13, 94, 1, C.woodLight);
  k.rect(1, 16, 94, 1, C.woodDark);
}

/** A few short brush flicks in gold: decoration, not writing (the CAUDOI_MARKS rules of tet.mjs). */
const STROKES = [
  ["..gg", ".g..", "g..."],
  ["gg..", "..g.", "...d"],
  [".ggg", "....", "gg.."],
  ["g...", ".gg.", "...d"],
];

/** A hanging red scroll with a gold roller above and below, 11 wide, from `y` down `h` rows. */
function scroll(
  /** @type {Canvas} */ k,
  /** @type {number} */ x,
  /** @type {number} */ y,
  /** @type {number} */ h,
  /** @type {number} */ first,
) {
  k.rect(x + 1, y + 2, 9, h - 4, C.red);
  k.rect(x + 1, y + 2, 1, h - 4, C.redLight);
  k.rect(x + 9, y + 2, 1, h - 4, C.redDark);
  for (let i = 0; y + 5 + i * 7 + 3 <= y + h - 4; i++) {
    k.rows(x + 3, y + 5 + i * 7, STROKES[(first + i) % STROKES.length], {
      g: C.gold,
      d: C.goldDark,
    });
  }
  for (const ry of [y, y + h - 2]) {
    k.rect(x, ry, 11, 1, C.gold);
    k.rect(x, ry + 1, 11, 1, C.goldDark);
    k.set(x, ry, C.goldLight);
  }
}

/** The round mirror in a wooden frame, with a pale glass and two light streaks. */
function mirror(/** @type {Canvas} */ k) {
  const cx = 46;
  const cy = 64;
  k.ellipse(cx, cy, 14, 14, (u, v) => (u + v < -0.3 ? C.woodLight : C.wood));
  k.ellipse(cx, cy, 11.4, 11.4, () => C.woodDark);
  k.ellipse(cx, cy, 10.4, 10.4, (u, v) => (u + v > 0.55 ? C.blueLight : C.woolShade));
  // Two diagonal streaks of light.
  for (let i = 0; i < 9; i++) k.set(cx - 7 + i, cy + 1 - i, C.white);
  for (let i = 0; i < 8; i++) k.set(cx - 6 + i, cy + 2 - i, C.white);
  for (let i = 0; i < 6; i++) k.set(cx - 1 + i, cy + 7 - i, C.wool);
}

/** The mai: its trunk rises in the gap between the middle and the right head, its boughs reach over the mirror. */
const TRUNK = /** @type {[number, number, [number, number][]][]} */ ([
  [
    7,
    4,
    [
      [66, 112],
      [64, 99],
      [66, 86],
      [72, 73],
      [76, 62],
      [76, 50],
    ],
  ],
  [
    4,
    1.5,
    [
      [75, 66],
      [67, 54],
      [63, 41],
      [52, 33],
      [40, 29],
    ],
  ],
  [
    3,
    1.5,
    [
      [76, 52],
      [81, 38],
      [74, 24],
      [72, 11],
    ],
  ],
  [
    2.5,
    1,
    [
      [63, 42],
      [62, 27],
      [55, 16],
      [48, 9],
    ],
  ],
  [
    2.5,
    1,
    [
      [75, 70],
      [86, 62],
      [86, 50],
      [90, 40],
    ],
  ],
  [
    2,
    1,
    [
      [79, 33],
      [87, 24],
      [88, 13],
    ],
  ],
  [
    2,
    1,
    [
      [66, 52],
      [57, 50],
      [52, 44],
    ],
  ],
]);

/** Blossom places: x, y, size (0 = a bud, 1 = a five-petal flower, 2 = a fuller one). */
const SPOTS = /** @type {[number, number, number][]} */ ([
  [48, 8, 2],
  [52, 12, 1],
  [57, 14, 2],
  [43, 15, 1],
  [65, 7, 1],
  [72, 9, 2],
  [77, 12, 1],
  [70, 14, 1],
  [89, 11, 2],
  [85, 15, 1],
  [61, 19, 1],
  [65, 22, 2],
  [52, 21, 2],
  [48, 25, 1],
  [80, 19, 1],
  [79, 24, 2],
  [90, 21, 1],
  [86, 26, 1],
  [39, 26, 2],
  [43, 30, 1],
  [35, 32, 1],
  [48, 31, 2],
  [58, 26, 2],
  [68, 31, 1],
  [72, 28, 2],
  [85, 32, 2],
  [90, 37, 1],
  [54, 37, 2],
  [58, 40, 1],
  [62, 35, 1],
  [75, 38, 1],
  [70, 43, 2],
  [66, 40, 1],
  [83, 42, 2],
  [90, 44, 1],
  [42, 37, 1],
  [52, 45, 2],
  [57, 48, 1],
  [61, 50, 1],
  [80, 49, 1],
  [88, 51, 2],
  [84, 58, 2],
  [91, 65, 1],
  [69, 59, 1],
  [88, 75, 2],
  [84, 71, 1],
  [36, 22, 0],
  [45, 21, 0],
  [59, 8, 0],
  [78, 5, 0],
  [84, 21, 0],
  [33, 39, 0],
  [46, 41, 0],
  [91, 29, 0],
  [71, 55, 0],
  [76, 67, 0],
  [56, 6, 0],
]);

/** Flowers by size (a bud, a small and a full five-petal one): l a lit petal, p a petal, d a shaded one, h the heart. */
const FLOWERS = [
  ["lp", "pd"],
  ["..l..", "llppp", ".php.", ".ppp.", ".p.d."],
  ["...l...", "..llp..", "lpppppp", ".pphpp.", "..hpp..", ".ppppd.", ".pp.dd."],
];

/**
 * The crown: each flower edged in a deeper yellow so the five petals stay apart, then one dark outline around the whole
 * layer, so the yellow blossoms stand out from the yellow wall and the boughs show in the gaps.
 */
function blossoms(/** @type {import("./raster.mjs").Img} */ img) {
  layer(img, (k) => {
    for (const [x, y, size] of [...SPOTS].sort((a, b) => a[1] - b[1])) {
      const rows = FLOWERS[size];
      const one = canvas(W, H);
      one.rows(x - (rows.length >> 1), y - (rows.length >> 1), rows, {
        l: C.maiLight,
        p: C.mai,
        d: C.maiHeart,
        h: C.maiHeart,
      });
      outline(one.img, size === 2 ? C.hornDark : C.goldDark);
      blit(k.img, one.img, 0, 0);
    }
  });
}

/** A round red paper lantern, 13 wide, on a thread from (cx, top): ribs, gold collars and a tassel. */
function lantern(
  /** @type {Canvas} */ k,
  /** @type {number} */ cx,
  /** @type {number} */ top,
  /** @type {number} */ y,
) {
  k.rect(cx, top, 1, y - top, C.woodDark);
  k.rows(cx - 3, y, ["lgggggd", "gggdddd"], { l: C.goldLight, g: C.gold, d: C.goldDark });
  k.rows(
    cx - 6,
    y + 2,
    [
      "...llrrrDD...",
      ".llDrrrrrDrD.",
      ".lrDrrrrrDrD.",
      "lrDrrrrrrrDrD",
      "lrDrrrrrrrDrD",
      "rrDrrrrrrrDrD",
      "rrDrrrrrrrDDD",
      ".rrDrrrrrDDD.",
      ".rrDrrrrrDDD.",
      "...DDDDDDD...",
    ],
    { l: C.redLight, r: C.red, D: C.redDark },
  );
  k.rows(cx - 3, y + 12, ["lgggggd", "ggddddd"], { l: C.goldLight, g: C.gold, d: C.goldDark });
  k.rows(cx - 2, y + 14, [".ggd.", "rrrDD", "rrrDD", "r.r.D", "r.r.D"], {
    g: C.gold,
    d: C.goldDark,
    r: C.red,
    D: C.redDark,
  });
}

/** The bench: a low bamboo back rail, the woven mat, the front pole and the two legs with their brace. */
function bench(/** @type {import("./raster.mjs").Img} */ img) {
  /** A horizontal bamboo pole, 4 px thick, with a joint every `step` px. */
  const pole = (
    /** @type {Canvas} */ k,
    /** @type {number} */ x,
    /** @type {number} */ y,
    /** @type {number} */ w,
    /** @type {number} */ h,
  ) => {
    k.rect(x, y, w, h, C.horn);
    k.rect(x, y, w, 1, C.maiLight);
    k.rect(x, y + h - 1, w, 1, C.hornDark);
    for (let jx = x + 9; jx < x + w - 3; jx += 17) {
      k.rect(jx, y, 1, h, C.wood);
      k.rect(jx + 1, y, 1, h, C.maiLight);
    }
  };
  // Back rail on short uprights, low enough to stay below the sitters' chins.
  layer(img, (k) => {
    pole(k, 3, 107, 90, 3);
  });
  // The legs under the seat.
  layer(img, (k) => {
    for (const x of [5, 29, 63, 87]) {
      k.rect(x, 119, 4, 7, C.horn);
      k.rect(x, 119, 1, 7, C.maiLight);
      k.rect(x + 3, 119, 1, 7, C.hornDark);
    }
  });
  // The seat: the woven straw mat with a red border. The hips and legs rest on it, above its front pole.
  layer(img, (k) => {
    k.rect(3, 111, 90, 7, C.red);
    // A diamond weave.
    for (let y = 112; y < 118; y++)
      for (let x = 5; x < 91; x++) {
        const strand = (x + y) % 4 === 0 || (x - y + 128) % 4 === 0;
        k.set(x, y, strand ? C.hornDark : C.goldDark);
      }
    k.rect(5, 112, 86, 1, C.stringLight);
  });
  // The front pole, and the corner posts that rise above the seat.
  layer(img, (k) => pole(k, 2, 118, 92, 3));
  layer(img, (k) => {
    for (const x of [1, 91]) {
      k.rect(x, 105, 4, 21, C.horn);
      k.rect(x, 105, 1, 21, C.maiLight);
      k.rect(x + 3, 105, 1, 21, C.hornDark);
      for (const y of [108, 117]) k.rect(x, y, 4, 1, C.wood);
    }
  });
}

/** A bánh chưng: a square green parcel of leaves tied crosswise with pale bamboo string. */
function parcel(/** @type {Canvas} */ k, /** @type {number} */ x, /** @type {number} */ y) {
  k.rect(x, y, 9, 7, C.leaf);
  k.rect(x, y, 9, 1, C.leafLight);
  k.rect(x, y, 1, 7, C.leafLight);
  k.rect(x, y + 6, 9, 1, C.leafDark);
  k.rect(x + 8, y, 1, 7, C.leafDark);
  k.rect(x + 4, y, 1, 7, C.stringLight);
  k.rect(x, y + 3, 9, 1, C.stringLight);
}

/** A flat woven tray with mứt and two tangerines, at the right end. */
function tray(/** @type {Canvas} */ k) {
  k.rows(
    84,
    110,
    [
      "...........",
      "..ooo.ooo..",
      ".oYooooYoo.",
      "tttooottttt",
      "tRRrrgrrRRt",
      "dtttttttttd",
      ".ddddddddd.",
    ],
    {
      o: C.orange,
      Y: C.maiLight,
      t: C.horn,
      R: C.red,
      r: C.redLight,
      g: C.leaf,
      d: C.hornDark,
    },
  );
}

/** White pebbles under the bench: single stones of three sizes, each with its own outline. */
function pebbles(/** @type {import("./raster.mjs").Img} */ img) {
  const tones = [C.white, C.woolMid, C.wool];
  const shapes = [
    [".mmm.", "mmmms", ".sss."],
    [".mm.", "mmms", ".ss."],
    [".mmmm.", "mmmmss"],
  ];
  // x, top row, shape
  const stones = /** @type {[number, number, number][]} */ ([
    [1, 124, 0],
    [10, 124, 1],
    [15, 125, 2],
    [22, 124, 0],
    [34, 124, 2],
    [40, 124, 0],
    [45, 124, 1],
    [50, 125, 2],
    [56, 124, 1],
    [68, 124, 2],
    [74, 124, 1],
    [79, 124, 0],
    [89, 124, 1],
  ]);
  stones.forEach(([x, y, shape], i) =>
    layer(img, (k) => k.rows(x, y, shapes[shape], { m: tones[i % 3], s: C.woolShade })),
  );
}

/** The whole scene, 96 x 128. */
export function drawTetBench() {
  const img = create(W, H);
  layer(img, wall);
  // The scrolls' cords lie flat on the wall, without an outline.
  fillRect(img, 10, 17, 1, 5, C.woodDark);
  fillRect(img, 24, 17, 1, 19, C.woodDark);
  layer(img, (k) => scroll(k, 5, 22, 44, 0));
  layer(img, (k) => scroll(k, 19, 36, 46, 2));
  layer(img, mirror);
  layer(img, (k) => {
    for (const [w0, w1, pts] of TRUNK) paintBranch(k, { pts, w0, w1 });
  });
  blossoms(img);
  layer(img, (k) => lantern(k, 68, 41, 47));
  layer(img, (k) => lantern(k, 85, 57, 63));
  bench(img);
  layer(img, (k) => {
    parcel(k, 1, 111);
    parcel(k, 2, 104);
  });
  layer(img, tray);
  pebbles(img);
  return img;
}

/** The review sheet: the scene at 1x, 2x and 4x on a light and a dark floor, with the 3 x 2 tile footprint. */
export function previewSheet() {
  const art = drawTetBench();
  const pad = 8;
  const scales = [1, 2, 4];
  const floors = [
    { fill: "#eadfca", line: "#d8c9ae" },
    { fill: "#3e4f78", line: "#4462b5" },
  ];
  const width = scales.reduce((s, n) => s + W * n + pad, pad);
  const band = H * 4 + pad * 2;
  const sheet = create(width, band * floors.length);
  floors.forEach((floor, f) => {
    fillRect(sheet, 0, band * f, width, band, floor.fill);
    const bottom = band * (f + 1) - pad;
    let x = pad;
    for (const n of scales) {
      for (let ty = 1; ty <= 2; ty++)
        fillRect(sheet, x, bottom - ty * 32 * n, W * n, 1, floor.line);
      for (let tx = 0; tx <= 3; tx++)
        fillRect(
          sheet,
          x + Math.min(tx * 32 * n, W * n - 1),
          bottom - 64 * n,
          1,
          64 * n,
          floor.line,
        );
      blit(sheet, n === 1 ? art : scaleNearest(art, n), x, bottom - H * n);
      x += W * n + pad;
    }
  });
  return sheet;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const out = resolve(root, ".cache/sprites/tet-bench-preview.png");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodePng(previewSheet()));
  console.log(`tet-bench: preview ${out}`);
  if (process.argv.includes("--export")) {
    writeFileSync(
      resolve(root, "assets/art/export/scene.tet.bench.png"),
      encodePng(drawTetBench()),
    );
    console.log("tet-bench: scene.tet.bench.png");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
