// Christmas decor set: a big tree (2 x 4 tiles, 64 x 128), a snowman, Santa and an original Snow Queen (1 x 1 tile
// with 16 px headroom, 32 x 48). Pixels are drawn by code; every colour is a style guide section 3 colour and every
// silhouette gets the 1 px outline `#2a3140`. Run `node scripts/sprites/xmas.mjs [--export]`: writes a review sheet
// to .cache/sprites/xmas-preview.png, and with --export the PNGs to assets/art/export/decor.xmas.*.png.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodePng } from "./png.mjs";
import { blit, create, fillRect, outline, rgba, scaleNearest } from "./raster.mjs";

export const OUTLINE = "#2a3140";

/** Colours by role; all from the style guide section 3 table. */
export const C = {
  leaf: "#4ea56b",
  leafDark: "#337a4d",
  leafLight: "#7cc893",
  trunk: "#a86d36",
  trunkDark: "#3a2a20",
  red: "#d64a52",
  redDark: "#a8343c",
  redLight: "#e86a5a",
  gold: "#f2c14e",
  goldDark: "#d4b46a",
  goldLight: "#fff6d8",
  glow: "#fff3c4",
  blue: "#5a7bd6",
  blueDark: "#4462b5",
  blueLight: "#7d98e3",
  sky: "#38bdf8",
  mint: "#5ee08f",
  snow: "#fbf7f0",
  snowShade: "#d2d8e0",
  snowDeep: "#c9d9ea",
  skin: "#f3e6d0",
  blush: "#e8b8a0",
  eye: "#262b33",
  iris: "#3b7dd4",
  dark: "#262b33",
  darkLight: "#3a4250",
  carrot: "#f59e0b",
  stick: "#a86d36",
  hair: "#a86d36",
  hairDark: "#3a2a20",
  hairLight: "#c98a4b",
  lav: "#cbc4e5",
  lavLight: "#d3cdea",
  lavDark: "#bcb3db",
  ice: "#bfe3f5",
  iceLight: "#eaf7ff",
};

/** @typedef {{w:number,h:number,data:Uint8Array}} Img */

/** A drawing surface with a few pixel primitives. @param {number} w @param {number} h */
function canvas(w, h) {
  const img = create(w, h);
  const set = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ hex) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    img.data.set(rgba(hex), (y * w + x) * 4);
  };
  const solid = (/** @type {number} */ x, /** @type {number} */ y) =>
    x >= 0 && y >= 0 && x < w && y < h && img.data[(y * w + x) * 4 + 3] !== 0;
  /** Filled ellipse; `fill(dx, dy)` picks the colour from the offset to the centre (normalised -1..1). */
  const ellipse = (
    /** @type {number} */ cx,
    /** @type {number} */ cy,
    /** @type {number} */ rx,
    /** @type {number} */ ry,
    /** @type {(u:number,v:number)=>string} */ fill,
  ) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const u = (x - cx) / rx;
        const v = (y - cy) / ry;
        if (u * u + v * v <= 1.0) set(x, y, fill(u, v));
      }
    }
  };
  /** Paints hand-drawn rows at (x0, y0); `.` is skipped. */
  const rows = (
    /** @type {number} */ x0,
    /** @type {number} */ y0,
    /** @type {string[]} */ r,
    /** @type {Record<string,string>} */ legend,
  ) => {
    r.forEach((line, j) =>
      [...line].forEach((ch, i) => {
        if (ch === ".") return;
        const hex = legend[ch];
        if (!hex) throw new Error(`no colour for '${ch}'`);
        set(x0 + i, y0 + j, hex);
      }),
    );
  };
  const rect = (
    /** @type {number} */ x,
    /** @type {number} */ y,
    /** @type {number} */ rw,
    /** @type {number} */ rh,
    /** @type {string} */ hex,
  ) => fillRect(img, x, y, rw, rh, hex);
  return { img, set, solid, ellipse, rows, rect };
}

/** Moves the drawing down so its lowest opaque row is the canvas bottom (the footprint's bottom edge). @param {Img} img */
function ground(img) {
  let low = -1;
  for (let y = img.h - 1; y >= 0 && low < 0; y--) {
    for (let x = 0; x < img.w; x++) if (img.data[(y * img.w + x) * 4 + 3]) low = y;
  }
  const out = create(img.w, img.h);
  blit(out, img, 0, img.h - 1 - low);
  return out;
}

/** Three-tone shading from the top-left light: light, mid, dark by the offset to the centre. */
const shade3 =
  (/** @type {string} */ light, /** @type {string} */ mid, /** @type {string} */ dark, k = 0.45) =>
  (/** @type {number} */ u, /** @type {number} */ v) =>
    u + v < -k * 1.6 ? light : u * 0.8 + v > k ? dark : mid;

// ---------------------------------------------------------------- tree

/** The big tree: 64 x 128 (2 tiles wide, 4 tall); the bottom 64 px are its 2 x 2 footprint. */
export function drawTree() {
  const W = 64;
  const H = 128;
  const k = canvas(W, H);
  const cx = 31.5;
  // Five tiers, widest at the bottom, each with a scalloped hem.
  const tiers = [
    { top: 12, bottom: 32, hw: 11 },
    { top: 22, bottom: 48, hw: 17 },
    { top: 35, bottom: 65, hw: 22 },
    { top: 50, bottom: 83, hw: 26 },
    { top: 66, bottom: 101, hw: 30 },
  ];
  /** Which tier owns a pixel (upper tiers are drawn last, so they win). */
  const owner = new Int8Array(W * H).fill(-1);
  for (let t = tiers.length - 1; t >= 0; t--) {
    const { top, bottom, hw } = tiers[t];
    for (let y = top; y <= bottom; y++) {
      const f = (y - top) / (bottom - top);
      const half = 1 + hw * Math.pow(f, 0.92);
      for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half); x++) {
        if (Math.abs(x - cx) > half) continue;
        owner[y * W + x] = t;
      }
    }
    // Hem teeth: one row of 2 px points under the tier, 4 px period.
    const half = 1 + hw;
    for (let x = Math.ceil(cx - half) + 1; x <= cx + half - 1; x++) {
      if ((x + 64) % 4 < 2) owner[(bottom + 1) * W + x] = t;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = owner[y * W + x];
      if (t < 0) continue;
      const { top, bottom, hw } = tiers[t];
      const f = (y - top) / (bottom - top);
      const half = 1 + hw * Math.pow(f, 0.92);
      const u = (x - cx) / half;
      // Under the hem of the tier above: a 2 px shadow band.
      const above = (dy) => y - dy >= 0 && owner[(y - dy) * W + x] === t - 1;
      let c = C.leaf;
      if (above(1) || above(2)) c = C.leafDark;
      else if (u > 0.5) c = C.leafDark;
      else if (u < -0.62) c = C.leafLight;
      // Needle strokes: short light diagonals on the lit side, dark ones on the right.
      else if ((x + y * 3) % 13 === 0 && u < -0.2 && f > 0.3 && f < 0.85) c = C.leafLight;
      else if ((x * 3 - y) % 17 === 0 && u > 0.2 && f > 0.3 && f < 0.85) c = C.leafDark;
      if (y > bottom) c = C.leafDark;
      k.set(x, y, c);
    }
  }
  const onTree = (x, y) => owner[y * W + x] >= 0;
  // Garlands: a drooping bead chain across tiers 1..4, gold and warm light alternating.
  for (const [t, drop] of [
    [1, 0.55],
    [2, 0.5],
    [3, 0.45],
    [4, 0.5],
  ]) {
    const { top, bottom, hw } = tiers[t];
    const y0 = top + (bottom - top) * drop;
    for (let x = Math.ceil(cx - hw); x <= cx + hw; x += 2) {
      const s = (x - cx) / hw;
      const y = Math.round(y0 + 5 * (1 - s * s) - 3 * s);
      if (onTree(x, y) && owner[y * W + x] === t) k.set(x, y, x % 4 === 0 ? C.gold : C.glow);
    }
  }
  // Baubles: 3 x 3 balls with a highlight and a dark lower-right pixel.
  const ball = (x, y, mid, light, dark) =>
    k.rows(x - 1, y - 1, [".mm.", "lmmm", "mmmd", ".dd."], { m: mid, l: light, d: dark });
  const red = [C.red, C.redLight, C.redDark];
  const blue = [C.blue, C.blueLight, C.blueDark];
  const gold = [C.gold, C.goldLight, C.goldDark];
  for (const [x, y, col] of [
    [27, 27, red],
    [36, 24, gold],
    [22, 40, blue],
    [33, 37, red],
    [41, 44, gold],
    [18, 55, gold],
    [29, 52, blue],
    [42, 58, red],
    [13, 73, red],
    [25, 69, gold],
    [37, 75, blue],
    [48, 72, gold],
    [10, 92, blue],
    [21, 88, red],
    [33, 94, gold],
    [45, 89, red],
    [54, 95, blue],
  ]) {
    ball(x, y, ...col);
  }
  // Twinkle lights: single bright pixels.
  for (const [x, y, c] of [
    [31, 19, C.glow],
    [24, 33, C.sky],
    [40, 33, C.glow],
    [15, 47, C.glow],
    [46, 50, C.mint],
    [24, 61, C.sky],
    [35, 63, C.glow],
    [10, 81, C.glow],
    [29, 80, C.mint],
    [52, 82, C.glow],
    [16, 99, C.sky],
    [40, 100, C.glow],
  ]) {
    if (onTree(x, y)) k.set(x, y, c);
  }
  // Trunk and a red pot with a gold band.
  k.rect(28, 100, 8, 6, C.trunk);
  k.rect(34, 100, 2, 6, C.trunkDark);
  k.rows(
    19,
    104,
    [
      "..llllllllllllllllllllll..",
      ".lmmmmmmmmmmmmmmmmmmmmmmd.",
      ".rrrrrrrrrrrrrrrrrrrrrrrr.",
      ".rRRRRRRRRRRRRRRRRRRRRRDr.",
      "..gGGGGGGGGGGGGGGGGGGGGd..",
      "..gGGGGGGGGGGGGGGGGGGGGd..",
      "..RRRRRRRRRRRRRRRRRRRRRD..",
      "..lRRRRRRRRRRRRRRRRRRRRD..",
      "..lRRRRRRRRRRRRRRRRRRRRD..",
      "...RRRRRRRRRRRRRRRRRRRD...",
      "...lRRRRRRRRRRRRRRRRRRD...",
      "...RRRRRRRRRRRRRRRRRRRD...",
      "....DDDDDDDDDDDDDDDDDD....",
    ].map((r) => r),
    {
      l: C.redLight,
      m: C.trunkDark,
      d: C.redDark,
      r: C.red,
      R: C.red,
      D: C.redDark,
      g: C.goldLight,
      G: C.gold,
    },
  );
  // Soil seen from above inside the rim.
  k.rect(22, 105, 20, 1, C.trunkDark);
  k.rect(28, 104, 8, 2, C.trunk);
  // Two gifts in front of the pot.
  k.rows(
    4,
    110,
    [
      "..lllllGlllll.",
      ".lrrrrrGrrrrrd",
      ".GGGGGGGGGGGGd",
      ".lrrrrrGrrrrrd",
      ".rrrrrrGrrrrrd",
      ".rRRRRRgRRRRRd",
      ".RRRRRRGRRRRRd",
      ".RRRRRRGRRRRRd",
      ".RRRRRRGRRRRRd",
      ".RRRRRRGRRRRRd",
      ".RRRRRRGRRRRRd",
      "..DDDDDDDDDDD.",
    ],
    { l: C.redLight, r: C.red, R: C.red, D: C.redDark, d: C.redDark, G: C.gold, g: C.goldDark },
  );
  k.rows(5, 107, ["..G.G..", "...G..."], { G: C.gold });
  k.rows(
    45,
    112,
    [
      ".lllllRllll.",
      "lbbbbbRbbbbd",
      "RRRRRRRRRRRd",
      "lBBBBBRBBBBd",
      "BBBBBBRBBBBd",
      "BBBBBBRBBBBd",
      "BBBBBBRBBBBd",
      "BBBBBBRBBBBd",
      ".DDDDDDDDDD.",
    ],
    { l: C.blueLight, b: C.blue, B: C.blue, d: C.blueDark, D: C.blueDark, R: C.red },
  );
  k.rows(49, 109, ["R.R..", ".RR.."], { R: C.red });
  // The star on top.
  k.rows(
    26,
    1,
    [
      ".....h.....",
      ".....h.....",
      "....hgg....",
      "hhhhhggggdd",
      ".hgggggggd.",
      "..hgggggd..",
      "..ggg.ggd..",
      ".ggd...gdd.",
      ".gd.....dd.",
    ],
    { h: C.goldLight, g: C.gold, d: C.goldDark },
  );
  // A 1 px trunk link between star and the top tier.
  k.rect(31, 10, 2, 2, C.leafDark);
  outline(k.img, OUTLINE);
  return ground(k.img);
}

// ---------------------------------------------------------------- snowman

/** A snowman: three snow balls, a top hat, a red scarf, stick arms. 32 x 48. */
export function drawSnowman() {
  const k = canvas(32, 48);
  const snow = shade3(C.snow, C.snow, C.snowShade, 0.35);
  k.ellipse(15.5, 38, 11, 8.5, snow);
  k.ellipse(15.5, 25.5, 8, 6.5, snow);
  k.ellipse(15.5, 14.5, 6.5, 5.8, snow);
  // Deep shade where balls meet.
  for (const [y, a, b] of [
    [31, 9, 22],
    [19, 11, 20],
  ]) {
    for (let x = a; x <= b; x++) if (k.solid(x, y)) k.set(x, y, C.snowShade);
  }
  // Scarf: a band round the neck and a tail hanging on the left.
  k.rows(8, 18, [".rrrrrrrrrrrrrrd", "rRRRRRRRRRRRRRRd", ".DDDDDDDDDDDDDD."], {
    r: C.redLight,
    R: C.red,
    D: C.redDark,
    d: C.redDark,
  });
  k.rows(9, 21, ["RRd", "RRd", "RRd", "RRd", "rRd", "D.D"], {
    R: C.red,
    d: C.redDark,
    r: C.redLight,
    D: C.redDark,
  });
  // Face: coal eyes, a carrot nose, a coal smile.
  k.rows(13, 11, ["e....e", "e....e"], { e: C.eye });
  k.rows(16, 13, ["cc", ".ccC"], { c: C.carrot, C: C.goldDark });
  k.rows(13, 15, ["e....e", ".eeee."], { e: C.darkLight });
  // Coal buttons.
  for (const y of [24, 28, 35, 40]) k.set(15, y, C.dark);
  // Stick arms with twig fingers.
  k.rows(1, 20, ["s.s.....", ".ss.....", "..ss....", "...sss..", "......ss"], { s: C.stick });
  k.rows(23, 20, [".....s.s", ".....ss.", "....ss..", "..sss...", "ss......"], { s: C.stick });
  // Top hat with a red band and a sprig of holly.
  k.rows(
    9,
    1,
    [
      "...hhhhhhhhh..",
      "...hkkkkkkkkd.",
      "...hkkkkkkkkd.",
      "...hkkkkkkkkd.",
      "...hkkkkkkkkd.",
      "...RRRRRRRRRd.",
      "...hkkkkkkkkd.",
      ".hhkkkkkkkkkkd",
      ".ddddddddddddd",
    ],
    { h: C.darkLight, k: C.dark, d: C.dark, R: C.red },
  );
  k.rows(18, 4, ["gg.", "gGr", ".rr"], { g: C.leaf, G: C.leafDark, r: C.red });
  outline(k.img, OUTLINE);
  return ground(k.img);
}

// ---------------------------------------------------------------- Santa

/** Santa: red suit with white fur, belt, a beard, a floppy hat with a pompom. 32 x 48. */
export function drawSanta() {
  const k = canvas(32, 48);
  // Boots.
  k.rows(8, 42, [".kkkkk..kkkkk.", "kKkkkk..kKkkkk", "kKkkkkk.kKkkkkk", ".kkkkk...kkkkk."], {
    k: C.dark,
    K: C.darkLight,
  });
  // Coat: a round belly, light left, dark right.
  k.ellipse(15.5, 33, 10.5, 9, shade3(C.redLight, C.red, C.redDark, 0.4));
  k.rect(7, 26, 18, 4, C.red);
  k.rect(22, 26, 3, 4, C.redDark);
  // Fur hem and front strip.
  k.rows(
    5,
    39,
    [".wwwwwwwwwwwwwwwwwwwww", "wwwwwwwwwwwwwwwwwwwwws", ".ssssssssssssssssssss."].map((r) =>
      r.slice(0, 22),
    ),
    { w: C.snow, s: C.snowShade },
  );
  k.rect(15, 27, 2, 12, C.snow);
  k.rect(17, 27, 1, 12, C.snowShade);
  // Belt with a gold buckle.
  k.rect(6, 33, 21, 3, C.dark);
  k.rows(13, 32, ["GGGGGG", "Gd..dG", "Gd..dG", "GGGGGd"], { G: C.gold, d: C.goldDark });
  k.rect(15, 33, 2, 2, C.dark);
  // Arms: sleeves with fur cuffs and dark mittens.
  k.rows(
    2,
    26,
    [
      ".rrrr",
      "rRRRR",
      "rRRRR",
      "rRRRR",
      "rRRRR",
      "rRRRR",
      "wwwww",
      "sssss",
      "kkkk.",
      "kKkk.",
      ".kk..",
    ],
    { r: C.redLight, R: C.red, w: C.snow, s: C.snowShade, k: C.dark, K: C.darkLight },
  );
  k.rows(
    25,
    26,
    [
      "RRRR.",
      "RRRRd",
      "RRRRd",
      "RRRRd",
      "RRRRd",
      "RRRRd",
      "wwwww",
      "sssss",
      ".kkkk",
      ".kKkk",
      "..kk.",
    ],
    { R: C.red, d: C.redDark, w: C.snow, s: C.snowShade, k: C.dark, K: C.darkLight },
  );
  // Head: face, then the big beard over the chin and chest.
  k.ellipse(15.5, 16.5, 6.5, 5.5, () => C.skin);
  k.ellipse(15.5, 23, 8, 6.5, shade3(C.snow, C.snow, C.snowShade, 0.5));
  k.rows(9, 17, ["ww....ww....ww"], { w: C.snow });
  // Eyes, cheeks, nose, moustache.
  k.rows(12, 15, [".e....e.", ".e....e.", "b..nn..b", ".mmmmmm.", "mmm..mmm"], {
    e: C.eye,
    b: C.blush,
    n: C.blush,
    m: C.snowShade,
  });
  k.rows(
    11,
    18,
    ["wwwwww", ".w..w."].map((r) => r),
    { w: C.snow },
  );
  k.set(15, 18, C.blush);
  k.set(16, 18, C.blush);
  // Hat: white fur band, red cone flopping right, pompom.
  k.rows(
    7,
    2,
    [
      "..........rrrr.......",
      "........rrRRRRR......",
      ".......rRRRRRRRRR....",
      "......rRRRRRRRRRRRR..",
      ".....rRRRRRRRRRRRRRD.",
      "....rRRRRRRRRRRRRD.D.",
      "....RRRRRRRRRRRRRD...",
      "...rRRRRRRRRRRRRRD...",
      "..wwwwwwwwwwwwwwwww..",
      "..wwwwwwwwwwwwwwwwws.",
      "...ssssssssssssssss..",
    ],
    { r: C.redLight, R: C.red, D: C.redDark, w: C.snow, s: C.snowShade },
  );
  k.ellipse(26.5, 8, 2.4, 2.4, shade3(C.snow, C.snow, C.snowShade, 0.3));
  outline(k.img, OUTLINE);
  return ground(k.img);
}

// ---------------------------------------------------------------- Snow Queen (original character)

/**
 * An original Snow Queen (not a copy of any film character): auburn hair in a high bun, a small gold crown, a royal
 * blue gown with a white fur hem, a lavender cape, and a staff topped with an ice star. 32 x 48.
 */
export function drawSnowQueen() {
  const k = canvas(32, 48);
  // Cape behind: a lavender bell, wider than the gown.
  k.rows(
    3,
    24,
    [
      ".....llllllllllllllll.....",
      "....lLLLLLLLLLLLLLLLLd....",
      "...lLLLLLLLLLLLLLLLLLLd...",
      "...lLLLLLLLLLLLLLLLLLLd...",
      "..lLLLLLLLLLLLLLLLLLLLLd..",
      "..lLLLLLLLLLLLLLLLLLLLLd..",
      "..lLLLLLLLLLLLLLLLLLLLLd..",
      ".lLLLLLLLLLLLLLLLLLLLLLLd.",
      ".lLLLLLLLLLLLLLLLLLLLLLLd.",
      ".lLLLLLLLLLLLLLLLLLLLLLLd.",
      ".lLLLLLLLLLLLLLLLLLLLLLLd.",
      "lLLLLLLLLLLLLLLLLLLLLLLLLd",
      "lLLLLLLLLLLLLLLLLLLLLLLLLd",
      "lLLLLLLLLLLLLLLLLLLLLLLLLd",
      "lLLLLLLLLLLLLLLLLLLLLLLLLd",
      "lLLLLLLLLLLLLLLLLLLLLLLLLd",
      "lLLLLLLLLLLLLLLLLLLLLLLLLd",
      "lLLLLLLLLLLLLLLLLLLLLLLLLd",
      "lLLLLLLLLLLLLLLLLLLLLLLLLd",
      ".dddddddddddddddddddddddd.",
    ],
    { l: C.lavLight, L: C.lav, d: C.lavDark },
  );
  // Gown: a royal blue bell over the cape, with a fur hem.
  k.rows(
    7,
    25,
    [
      "......lbbbbbd.....",
      ".....lbbbbbbbd....",
      ".....lbbbbbbbd....",
      "....lbbbbbbbbbd...",
      "....lbbbbbbbbbd...",
      "....lbbbbbbbbbd...",
      "...lbbbbbbbbbbbd..",
      "...lbbbbbbbbbbbd..",
      "...lbbbbbbbbbbbd..",
      "..lbbbbbbbbbbbbbd.",
      "..lbbbbbbbbbbbbbd.",
      "..lbbbbbbbbbbbbbd.",
      ".lbbbbbbbbbbbbbbbd",
      ".lbbbbbbbbbbbbbbbd",
      ".lbbbbbbbbbbbbbbbd",
      ".lbbbbbbbbbbbbbbbd",
      "wwwwwwwwwwwwwwwwww",
      "wwwwwwwwwwwwwwwwws",
      ".ssssssssssssssss.",
    ],
    { l: C.blueLight, b: C.blue, d: C.blueDark, w: C.snow, s: C.snowShade },
  );
  // Small snowflake sparkles on the gown.
  for (const [x, y] of [
    [12, 31],
    [18, 34],
    [10, 38],
    [20, 39],
    [15, 37],
  ])
    k.set(x, y, C.iceLight);
  // Bodice and a gold waist band.
  k.rows(
    11,
    20,
    ["..lbbbbbd..", ".lbbbbbbbd.", ".lbbbbbbbd.", ".lbbbbbbbd.", "..lbbbbbd..", "..GGGGGGG.."],
    { l: C.blueLight, b: C.blue, d: C.blueDark, G: C.gold },
  );
  // Fur collar on the shoulders.
  k.rows(7, 19, ["..wwwwwwwwwwwwwww.", ".wwwwww.....wwwwws", ".ss..........ssss."], {
    w: C.snow,
    s: C.snowShade,
  });
  // Arms: the left hand on the waist, the right one holds the staff.
  k.rows(7, 21, ["bb", "bb", "bb", "bb", "kk"], { b: C.blue, k: C.skin });
  k.rows(22, 21, ["bbb", "bbd", ".bd", ".kk"], { b: C.blue, d: C.blueDark, k: C.skin });
  // Shadow between the arms and the bodice, so no hole shows through.
  k.rect(10, 21, 2, 4, C.blueDark);
  k.rect(21, 22, 1, 3, C.blueDark);
  k.set(22, 23, C.blueDark);
  // Neck and face.
  k.rect(15, 17, 2, 2, C.skin);
  k.ellipse(15.5, 12, 5.6, 5.4, () => C.skin);
  // Hair: auburn, side-swept fringe, framing the face to the shoulders, a high bun.
  k.rows(
    9,
    2,
    [
      "......hhhh.....",
      ".....hHHHHd....",
      ".....hHHHHd....",
      "......dddd.....",
      "...hhHHHHHHhh..",
      "..hHHHHHHHHHHd.",
      ".hHHHHHHHHHHHHd",
      ".hHHHHHHH...HHd",
      ".hHH.......HHHd",
      ".hH.........HHd",
      ".hH..........Hd",
      ".hH..........Hd",
      ".hH..........Hd",
      ".hHd........dHd",
      ".hHd........dHd",
      "..dd........dd.",
    ],
    { h: C.hairLight, H: C.hair, d: C.hairDark },
  );
  // Crown on the hairline: three gold points with an ice gem.
  k.rows(11, 4, ["G...G...G", "GG.GiG.GG", "GGGGGGGGG"], { G: C.gold, i: C.ice });
  // Face: eyes with blue irises and a highlight, blush, a small smile.
  k.rows(12, 11, [".ee..ee.", ".iE..iE.", "b......b", "...mm..."], {
    e: C.eye,
    i: C.iris,
    E: C.iceLight,
    b: C.blush,
    m: C.red,
  });
  // Staff on the right, topped with an ice star.
  k.rect(26, 9, 1, 36, C.goldDark);
  k.rect(25, 9, 1, 36, C.gold);
  k.rows(
    22,
    1,
    ["...i...", "...I...", ".iIIIi.", "iIIwIIi", ".iIIIi.", "...I...", "...i...", "..G.G.."],
    { i: C.ice, I: C.iceLight, w: "#ffffff", G: C.gold },
  );
  outline(k.img, OUTLINE);
  return ground(k.img);
}

export const XMAS_KEYS = {
  "decor.xmas.tree": drawTree,
  "decor.xmas.snowman": drawSnowman,
  "decor.xmas.santa": drawSanta,
  "decor.xmas.snowqueen": drawSnowQueen,
};

/** A review sheet: every sprite at 1x and 4x on the snow floor, with 32 px tile lines. */
export function previewSheet() {
  const imgs = Object.values(XMAS_KEYS).map((f) => f());
  const pad = 8;
  const scale = 4;
  const w = imgs.reduce((s, i) => s + i.w * scale + pad, pad);
  const h = Math.max(...imgs.map((i) => i.h)) * scale + pad * 2;
  const sheet = create(w, h);
  fillRect(sheet, 0, 0, w, h, "#eef3f8");
  let x = pad;
  for (const img of imgs) {
    const y = h - pad - img.h * scale;
    // Tile grid under the sprite: one floor tile per 32 px column at the footprint row(s).
    for (let ty = 0; ty < img.h / 32; ty++) {
      for (let tx = 0; tx < img.w / 32; tx++) {
        const gx = x + tx * 32 * scale;
        const gy = h - pad - (ty + 1) * 32 * scale;
        fillRect(sheet, gx, gy, 32 * scale, 1, "#c9d9ea");
        fillRect(sheet, gx, gy, 1, 32 * scale, "#c9d9ea");
      }
    }
    blit(sheet, scaleNearest(img, scale), x, y);
    x += img.w * scale + pad;
  }
  return sheet;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const out = process.argv.includes("--out")
    ? resolve(process.argv[process.argv.indexOf("--out") + 1])
    : resolve(root, ".cache/sprites/xmas-preview.png");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodePng(previewSheet()));
  console.log(`xmas: preview ${out}`);
  if (process.argv.includes("--export")) {
    const dir = resolve(root, "assets/art/export");
    for (const [key, draw] of Object.entries(XMAS_KEYS)) {
      writeFileSync(resolve(dir, `${key}.png`), encodePng(draw()));
      console.log(`xmas: ${key}.png`);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
