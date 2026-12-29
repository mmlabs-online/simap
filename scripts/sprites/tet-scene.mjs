// The Tết corner scene item (SIM-297, LAY-07 *Scene items*): a tall backdrop with a tiled roof, two red lanterns, a
// string of lì xì envelopes, and a mai (yellow apricot) and a đào (pink peach) in vases. The canvas is 96 x 128: the
// roof overhangs above the footprint (rows 0 to 63), the backdrop stands on the back tile row (64 to 95) and the front
// tile row (96 to 127) is fully transparent, so three characters can stand there. Original code-drawn pixel art in the
// Tết palette of tet.mjs; no readable characters. Each part is outlined on its own layer so it stays readable over
// the wall. Run `node scripts/sprites/tet-scene.mjs [--export]`: writes a review sheet to
// .cache/sprites/tet-scene-preview.png, and with --export assets/art/export/scene.tet.png.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodePng } from "./png.mjs";
import { blit, create, fillRect, outline, scaleNearest } from "./raster.mjs";
import { C, OUTLINE, canvas, paintBranch } from "./tet.mjs";

const W = 96;
const H = 128;

/** @typedef {ReturnType<typeof canvas>} Canvas */

/** One part drawn on its own layer, outlined, then laid over `img`. @param {import("./raster.mjs").Img} img @param {(k: Canvas) => void} draw */
export function layer(img, draw) {
  const k = canvas(W, H);
  draw(k);
  outline(k.img, OUTLINE);
  blit(img, k.img, 0, 0);
}

/** The wall between two red pillars, on a low wooden step. The wall stays plain where heads will be (rows 78 to 89). */
function wall(/** @type {Canvas} */ k) {
  k.rect(7, 26, 82, 64, C.skin);
  // Shade under the eave and a thin gold frame.
  k.rect(7, 28, 82, 3, C.stringLight);
  k.rect(10, 33, 1, 51, C.goldDark);
  k.rect(85, 33, 1, 51, C.goldDark);
  k.rect(10, 33, 76, 1, C.goldDark);
  k.rect(10, 84, 76, 1, C.goldDark);
  for (const x of [3, 87]) {
    k.rect(x, 26, 6, 64, C.red);
    k.rect(x, 26, 2, 64, C.redLight);
    k.rect(x + 5, 26, 1, 64, C.redDark);
    for (const y of [34, 80]) {
      k.rect(x, y, 6, 2, C.gold);
      k.rect(x, y + 2, 6, 1, C.goldDark);
    }
  }
  // Stone pillar bases and the step.
  for (const x of [2, 86]) {
    k.rect(x, 87, 8, 3, C.woolShade);
    k.rect(x, 87, 8, 1, C.woolMid);
  }
  k.rect(1, 90, 94, 5, C.wood);
  k.rect(1, 90, 94, 1, C.woodLight);
  k.rect(1, 93, 94, 1, C.gold);
  k.rect(1, 94, 94, 1, C.woodDark);
}

/** The eave beam under the roof, with gold studs. */
function beam(/** @type {Canvas} */ k) {
  k.rect(3, 26, 90, 4, C.redDark);
  k.rect(3, 26, 90, 1, C.woodDark);
  for (let x = 7; x < 90; x += 8) k.rect(x, 27, 2, 2, C.gold);
}

/** The roof: rows of curved terracotta tiles, a ridge with a gold pearl, and corners that curl upwards. */
function roof(/** @type {Canvas} */ k) {
  const top = 8;
  const bottom = 23;
  // The slope widens from the ridge to the eave, covered in rows of rounded tiles; every other row is offset by half
  // a tile.
  const tile = ["mllmmm", "Dlmmmm", "DDmmmD", "mDDDDm"];
  const shades = /** @type {Record<string,string>} */ ({
    l: C.redLight,
    m: C.daoDark,
    D: C.daoHeart,
  });
  for (let y = top; y <= bottom; y++) {
    const inset = Math.round(2 + (12 * (bottom - y)) / (bottom - top));
    const row = Math.floor((y - top) / 4);
    for (let x = inset; x < W - inset; x++) {
      k.set(x, y, shades[tile[(y - top) % 4][(x + (row % 2) * 3) % 6]]);
    }
  }
  // Round tile ends along the eave.
  k.rect(2, 23, 92, 1, C.woodDark);
  for (let x = 4; x < 91; x += 6) {
    k.rect(x, 23, 4, 2, C.gold);
    k.rect(x, 23, 2, 1, C.goldLight);
    k.rect(x + 1, 25, 2, 1, C.goldDark);
  }
  // Upturned corners (đầu đao).
  const corner = [
    "g.......",
    "gg......",
    "dgg.....",
    "rdg.....",
    "rrdg....",
    "rrrdggg.",
    "rrrrrrgg",
  ];
  const legend = { g: C.gold, d: C.goldDark, r: C.daoHeart };
  k.rows(1, 17, corner, legend);
  k.rows(
    87,
    17,
    corner.map((r) => [...r].reverse().join("")),
    legend,
  );
  // The ridge and its curled ends.
  k.rect(14, 6, 68, 3, C.daoHeart);
  k.rect(14, 6, 68, 1, C.gold);
  const end = ["gg....", "g.g...", "g.....", "gg....", ".ggg..", "..dggg", "..ddgg"];
  const gold = { g: C.gold, d: C.goldDark };
  k.rows(10, 2, end, gold);
  k.rows(
    80,
    2,
    end.map((r) => [...r].reverse().join("")),
    gold,
  );
  // The pearl in the middle of the ridge, between two small flames.
  k.rows(
    41,
    1,
    [".....llgg.....", "o...lgggggd..o", "oo..gggggdd.oo", ".oo.ggggddd.oo", "..ooogddddooo."],
    { l: C.goldLight, g: C.gold, d: C.goldDark, o: C.orange },
  );
}

/** A red board with a gold five-petal blossom between two coins (no characters). */
function board(/** @type {Canvas} */ k) {
  k.rect(41, 33, 14, 14, C.red);
  k.rect(42, 34, 12, 12, C.gold);
  k.rect(43, 35, 10, 10, C.redDark);
  blossom(k, 48, 40, { light: C.goldLight, petal: C.gold, dark: C.goldDark, heart: C.orange }, 2);
}

/** A large round red lantern, 15 wide, hanging from the beam with a gold collar above and below and a tassel. */
function lantern(/** @type {Canvas} */ k, /** @type {number} */ cx) {
  k.rect(cx, 29, 1, 3, C.gold);
  k.rows(cx - 4, 32, ["llggggddd", "ggggggddd"], { l: C.goldLight, g: C.gold, d: C.goldDark });
  k.rows(
    cx - 7,
    34,
    [
      "...lllrrrrrrD..",
      ".llrDrrrrrDrrD.",
      ".lrrDrrrrrDrrD.",
      "llrDrrrrrrrDrDD",
      "lrrDrrrrrrrDrDD",
      "lrrDrrrrrrrDrDD",
      "rrrDrrrrrrrDrDD",
      "rrrDrrrrrrrDrDD",
      "rrrDrrrrrrrDDDD",
      ".rrrDrrrrrDrDD.",
      ".rrrDrrrrrDDDD.",
      "...DDDDDDDDD...",
    ],
    { l: C.redLight, r: C.red, D: C.redDark },
  );
  // A gold lucky knot on the belly.
  k.rows(cx - 2, 37, ["..g..", ".gGg.", "gGoGg", ".gGg.", "..g.."], {
    g: C.gold,
    G: C.goldLight,
    o: C.orange,
  });
  k.rows(cx - 4, 46, ["llggggddd", "gggdddddd"], { l: C.goldLight, g: C.gold, d: C.goldDark });
  k.rows(cx - 2, 48, ["ggggd", ".gdd.", "rrrDD", "rrrrD", "rDrDr", "rDrDr", "r.r.D"], {
    g: C.gold,
    d: C.goldDark,
    r: C.red,
    D: C.redDark,
  });
}

/** A lì xì envelope, 9 x 13: a folded flap, a gold seal and a gold foot line, on a 2 px thread. */
function redEnvelope(/** @type {Canvas} */ k, /** @type {number} */ x, /** @type {number} */ y) {
  k.rect(x + 4, y - 2, 1, 2, C.goldDark);
  k.rows(
    x,
    y,
    [
      "lllllllll",
      "lDrrrrrDD",
      "lrDrrrDrD",
      "lrrDrDrrD",
      "lrrgGgrrD",
      "lrgGoGgrD",
      "lrrgGgrrD",
      "lrrrgrrrD",
      "lrrrrrrrD",
      "lrrrrrrrD",
      "lgggggggD",
      "lrrrrrrrD",
      "DDDDDDDDD",
    ],
    { l: C.redLight, r: C.red, D: C.redDark, g: C.gold, G: C.goldLight, o: C.orange },
  );
}

/** A round glazed vase on the step, 18 wide, from row 79 down to row 94. */
function vase(
  /** @type {Canvas} */ k,
  /** @type {number} */ x,
  /** @type {{l:string,m:string,d:string,band:string,dot:string}} */ c,
) {
  k.rows(
    x,
    79,
    [
      "..llllllllllllll..",
      "..ddddddddddddd...",
      "....mmmmmmmmmm....",
      "..llmmmmmmmmmmdd..",
      ".llmmmmmmmmmmmmdd.",
      ".lmmmmmmmmmmmmmdd.",
      "BBBBBBBBBBBBBBBBBB",
      "BoBBBoBBBoBBBoBBBo",
      "BBBBBBBBBBBBBBBBBB",
      ".lmmmmmmmmmmmmmdd.",
      ".lmmmmmmmmmmmmddd.",
      "..lmmmmmmmmmmmdd..",
      "...mmmmmmmmmddd...",
      "...dddddddddddd...",
      "....dddddddddd....",
    ],
    { l: c.l, m: c.m, d: c.d, B: c.band, o: c.dot },
  );
}

/**
 * @typedef {[number, number, number]} Spot  x, y, size (1 = 3 px flower, 2 = 5 px flower)
 * @typedef {{ back: string, petal: string, light: string, dark: string, heart: string }} Bloom
 */

/** A tree in a vase: its branches, then hand-placed blossoms (outlined as one layer over the branches). */
function tree(
  /** @type {import("./raster.mjs").Img} */ img,
  /** @type {[number, number][][]} */ branches,
  /** @type {Bloom} */ bloom,
  /** @type {Spot[]} */ spots,
) {
  layer(img, (k) => {
    branches.forEach((pts, i) =>
      paintBranch(k, { pts, w0: i === 0 ? 4 : 2, w1: i === 0 ? 2.5 : 1 }),
    );
  });
  // Each flower has a soft edge in the bloom's own shade, so the petals stay apart without a heavy dark mesh; the
  // whole crown then gets the dark outline. Lower flowers overlap the ones above.
  layer(img, (k) => {
    for (const [x, y, size] of [...spots].sort((a, b) => a[1] - b[1])) {
      const one = canvas(W, H);
      blossom(one, x, y, bloom, size);
      outline(one.img, bloom.back);
      blit(k.img, one.img, 0, 0);
    }
  });
}

/** A five-petal blossom seen from the front: 7 x 7 (size 2) or a 5 x 5 one (size 1), centred on (x, y). */
function blossom(
  /** @type {Canvas} */ k,
  /** @type {number} */ x,
  /** @type {number} */ y,
  /** @type {Bloom} */ c,
  /** @type {number} */ size,
) {
  const legend = { l: c.light, p: c.petal, d: c.dark, h: c.heart };
  if (size === 2) {
    k.rows(
      x - 3,
      y - 3,
      ["..lp...", "..lpp..", "lp.p.lp", "lpphppp", "..hhh..", ".lp.pd.", ".p...d."],
      legend,
    );
    return;
  }
  k.rows(x - 2, y - 2, ["..l..", "lp.pp", ".php.", "..p..", ".p.d."], legend);
}

/** The mai, on the left: branches from the vase up to the eave. */
const MAI = /** @type {[number, number][][]} */ ([
  [
    [15, 80],
    [13, 72],
    [17, 65],
    [15, 58],
  ],
  [
    [15, 74],
    [8, 66],
    [7, 57],
  ],
  [
    [17, 66],
    [24, 61],
    [27, 53],
  ],
  [
    [15, 59],
    [10, 49],
    [11, 40],
  ],
  [
    [15, 59],
    [20, 48],
    [18, 36],
  ],
  [
    [14, 76],
    [23, 73],
    [27, 68],
  ],
]);

/** The đào, on the right: the mai's branches mirrored, with a wider, lower spread. */
const DAO = /** @type {[number, number][][]} */ (
  MAI.map((pts) => pts.map(([x, y]) => [W - 1 - x, y]))
);

const MAI_SPOTS = /** @type {Spot[]} */ ([
  [18, 37, 2],
  [10, 42, 2],
  [24, 48, 1],
  [8, 52, 2],
  [17, 53, 2],
  [26, 57, 2],
  [11, 63, 2],
  [21, 66, 2],
  [28, 69, 1],
  [7, 73, 1],
  [14, 74, 2],
  [6, 35, 1],
]);

const DAO_SPOTS = /** @type {Spot[]} */ ([
  [77, 38, 2],
  [85, 43, 2],
  [71, 49, 1],
  [87, 53, 2],
  [78, 54, 2],
  [69, 58, 2],
  [84, 64, 2],
  [74, 67, 2],
  [67, 70, 1],
  [88, 74, 1],
  [81, 75, 2],
  [89, 36, 1],
]);

/** The backdrop: 96 x 128, rows 96 to 127 empty. */
export function drawTetScene() {
  const img = create(W, H);
  layer(img, wall);
  layer(img, beam);
  layer(img, roof);
  layer(img, board);
  tree(
    img,
    MAI,
    { back: C.hornDark, petal: C.mai, light: C.maiLight, dark: C.orange, heart: C.orange },
    MAI_SPOTS,
  );
  tree(
    img,
    DAO,
    { back: C.daoDark, petal: C.dao, light: C.daoPale, dark: C.dao, heart: C.daoLight },
    DAO_SPOTS,
  );
  layer(img, (k) =>
    vase(k, 6, { l: C.blueLight, m: C.blue, d: C.blueDark, band: C.gold, dot: C.redDark }),
  );
  layer(img, (k) =>
    vase(k, 72, { l: C.white, m: C.cream, d: C.creamDark, band: C.blue, dot: C.white }),
  );
  // The string the three envelopes hang from, sagging between the lanterns.
  const string = canvas(W, H);
  for (let x = 31; x <= 64; x++) {
    const t = (x - 47.5) / 16.5;
    string.set(x, Math.round(60 - 5 * t * t), C.woodDark);
  }
  blit(img, string.img, 0, 0);
  layer(img, (k) => {
    redEnvelope(k, 32, 60);
    redEnvelope(k, 43, 63);
    redEnvelope(k, 55, 60);
  });
  layer(img, (k) => lantern(k, 31));
  layer(img, (k) => lantern(k, 64));
  return img;
}

/** The review sheet: the backdrop at 1x, 2x and 4x on a light and a dark floor, with the 3 x 2 tile footprint. */
export function previewSheet() {
  const art = drawTetScene();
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
  const out = resolve(root, ".cache/sprites/tet-scene-preview.png");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodePng(previewSheet()));
  console.log(`tet-scene: preview ${out}`);
  if (process.argv.includes("--export")) {
    writeFileSync(resolve(root, "assets/art/export/scene.tet.png"), encodePng(drawTetScene()));
    console.log("tet-scene: scene.tet.png");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
