// Tết (Lunar New Year 2027) decor set: a yellow apricot blossom tree (mai) and a pink peach blossom tree (đào), both
// 2 x 4 tiles (64 x 128) like the Christmas tree, and a kumquat tree, an original Year of the Goat mascot, a five-fruit
// tray with bánh chưng and a hanging firecracker string (1 x 1 tile with 16 px headroom, 32 x 48). Pixels are drawn by
// code; every colour is a style guide section 3 colour and every silhouette gets the 1 px outline `#2a3140`.
// Run `node scripts/sprites/tet.mjs [--export]`: writes a review sheet to .cache/sprites/tet-preview.png, and with
// --export the PNGs to assets/art/export/decor.tet.*.png.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodePng } from "./png.mjs";
import { blit, create, fillRect, outline, rgba, scaleNearest } from "./raster.mjs";

export const OUTLINE = "#2a3140";

/** Colours by role; all from the style guide section 3 table. */
export const C = {
  // Branches and bark.
  bark: "#3a2a20",
  barkLight: "#a86d36",
  // Leaves.
  leaf: "#4ea56b",
  leafDark: "#337a4d",
  leafLight: "#7cc893",
  // Yellow apricot blossom (mai).
  mai: "#f2c14e",
  maiLight: "#fff6d8",
  maiDark: "#d4b46a",
  maiHeart: "#f59e0b",
  // Pink peach blossom (đào).
  dao: "#e58a80",
  daoLight: "#f4dbd1",
  daoPale: "#fffaf2",
  daoDark: "#c96f66",
  daoHeart: "#a8343c",
  // Reds and golds (envelopes, ribbons, lacquer).
  red: "#d64a52",
  redDark: "#a8343c",
  redLight: "#e86a5a",
  gold: "#f2c14e",
  goldDark: "#d4b46a",
  goldLight: "#fff6d8",
  orange: "#f59e0b",
  // Glazed blue ceramic.
  blue: "#5a7bd6",
  blueDark: "#4462b5",
  blueLight: "#7d98e3",
  // Cream ceramic.
  cream: "#f2efe9",
  creamDark: "#d6d1c6",
  // Goat wool, horns, face.
  wool: "#fbf7f0",
  woolShade: "#d2d8e0",
  woolMid: "#e9ecef",
  skin: "#f3e6d0",
  blush: "#e8b8a0",
  horn: "#d4b46a",
  hornDark: "#c98a4b",
  hornLight: "#fff6d8",
  eye: "#262b33",
  hoof: "#3a4250",
  white: "#ffffff",
  // Bamboo string, table wood.
  stringLight: "#eadfca",
  wood: "#a86d36",
  woodDark: "#3a2a20",
  woodLight: "#c98a4b",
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
    /** @type {(u:number,v:number,x:number,y:number)=>string|null} */ fill,
  ) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const u = (x - cx) / rx;
        const v = (y - cy) / ry;
        if (u * u + v * v > 1.0) continue;
        const c = fill(u, v, x, y);
        if (c) set(x, y, c);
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

/** A small deterministic PRNG (mulberry32), so every run draws the same pixels. @param {number} seed */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- blossom trees (mai, đào)

/**
 * @typedef {{ pts: [number, number][], w0: number, w1: number }} Branch  a polyline, thickness from w0 to w1
 * @typedef {{ back: string, petal: string, light: string, dark: string, heart: string }} Bloom
 */

/** Points along a branch polyline, one per pixel step, with the local thickness. @param {Branch} b */
function along(b) {
  /** @type {{x:number,y:number,w:number}[]} */
  const out = [];
  let total = 0;
  for (let i = 1; i < b.pts.length; i++) {
    total += Math.hypot(b.pts[i][0] - b.pts[i - 1][0], b.pts[i][1] - b.pts[i - 1][1]);
  }
  let run = 0;
  for (let i = 1; i < b.pts.length; i++) {
    const [x0, y0] = b.pts[i - 1];
    const [x1, y1] = b.pts[i];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.ceil(len * 2));
    for (let s = 0; s < n; s++) {
      const t = s / n;
      const f = (run + t * len) / total;
      out.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, w: b.w0 + (b.w1 - b.w0) * f });
    }
    run += len;
  }
  const last = b.pts[b.pts.length - 1];
  out.push({ x: last[0], y: last[1], w: b.w1 });
  return out;
}

/** Paints a branch: dark bark, a light pixel on the upper-left edge of thick parts. */
function paintBranch(/** @type {ReturnType<typeof canvas>} */ k, /** @type {Branch} */ b) {
  for (const p of along(b)) {
    const r = p.w / 2;
    for (let y = Math.floor(p.y - r); y <= Math.ceil(p.y + r); y++) {
      for (let x = Math.floor(p.x - r); x <= Math.ceil(p.x + r); x++) {
        const d = Math.hypot(x - p.x, y - p.y);
        if (d > Math.max(0.5, r)) continue;
        const lit = p.w >= 2.5 && x - p.x < -r + 1.2;
        k.set(x, y, lit ? C.barkLight : C.bark);
      }
    }
  }
}

/**
 * A five-petal blossom seen from above: a plus of petals around a heart, the upper-left petal lit. `size` 1 is the
 * 3 x 3 plus, 2 is a fuller 5 x 5 flower.
 */
function flower(
  /** @type {ReturnType<typeof canvas>} */ k,
  /** @type {number} */ x,
  /** @type {number} */ y,
  /** @type {Bloom} */ c,
  /** @type {number} */ size,
  /** @type {boolean} */ shaded,
) {
  const p = shaded ? c.dark : c.petal;
  if (size >= 2) {
    k.rows(x - 2, y - 2, [".lp.", "lpppp", "pphpd", ".ppdd", "..d.."], {
      l: c.light,
      p,
      h: c.heart,
      d: c.dark,
    });
    return;
  }
  k.rows(x - 1, y - 1, [".l.", "php", ".d."], {
    l: shaded ? c.petal : c.light,
    p,
    h: c.heart,
    d: c.dark,
  });
}

/** A lì xì envelope hanging on a 1 px string: red with a gold seal. */
function envelope(
  /** @type {ReturnType<typeof canvas>} */ k,
  /** @type {number} */ x,
  /** @type {number} */ y,
) {
  k.rows(x, y, [".s.", ".s.", "rrR", "rgR", "rrR", "DDD"], {
    s: C.goldDark,
    r: C.red,
    R: C.redDark,
    g: C.gold,
    D: C.redDark,
  });
}

/** A small hanging gold coin charm (round with a square hole look, no text). */
function charm(
  /** @type {ReturnType<typeof canvas>} */ k,
  /** @type {number} */ x,
  /** @type {number} */ y,
) {
  k.rows(x, y, [".s.", "lgg", "gdg", "ggd"], {
    s: C.goldDark,
    l: C.goldLight,
    g: C.gold,
    d: C.goldDark,
  });
}

/**
 * Draws a blossom tree on a 64 x 128 canvas: branches, then flower clusters along them, buds, decorations, pot.
 * @param {{ branches: Branch[], bloom: Bloom, seed: number, density: number, buds: string[], deco: (k: ReturnType<typeof canvas>) => void, pot: (k: ReturnType<typeof canvas>) => void }} o
 */
function blossomTree(o) {
  const k = canvas(64, 128);
  const rand = rng(o.seed);
  for (const b of o.branches) paintBranch(k, b);
  // Flowers: along the thinner parts of each branch, more towards the tips; each flower sits a little off the twig.
  /** @type {[number, number, number][]} */
  const spots = [];
  /** Keeps a flower only if it does not sit on top of another one, so each blossom stays readable. */
  const place = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ s) => {
    // Keep a 1 px margin for the outline inside the 64 px canvas.
    if (x - s - 1 < 1 || x + s + 1 > 62 || y - s - 1 < 1) return;
    const gap = s === 2 ? 3.4 : 2.8;
    if (spots.some(([sx, sy, ss]) => Math.hypot(sx - x, sy - y) < gap + (ss === 2 ? 0.8 : 0)))
      return;
    spots.push([x, y, s]);
  };
  // Tips first: every branch ends in a full flower.
  for (const b of o.branches) {
    const [tx, ty] = b.pts[b.pts.length - 1];
    place(tx, ty, 2);
  }
  for (const b of o.branches) {
    const pts = along(b);
    pts.forEach((p, i) => {
      if (p.w > 2.6) return;
      const tip = i / pts.length;
      if (rand() > o.density * (0.35 + tip)) return;
      const ang = rand() * Math.PI * 2;
      const r = 1 + rand() * 3.2;
      place(
        Math.round(p.x + Math.cos(ang) * r),
        Math.round(p.y + Math.sin(ang) * r),
        rand() < 0.4 ? 2 : 1,
      );
    });
  }
  // Paint the lower (darker) flowers first so the lit ones overlap them.
  spots.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  // A backing of shaded petals under every flower, so the blossoms read as soft clusters and not as loose crosses.
  for (const [x, y, s] of spots)
    k.ellipse(x + 0.5, y + 0.5, s + 0.9, s + 0.9, (u, v) =>
      u * 0.7 + v > 0.95 ? o.bloom.dark : o.bloom.back,
    );
  for (const [x, y, s] of spots) flower(k, x, y, o.bloom, s, rand() < 0.15);
  // Leaf buds: small green pairs poking out at twig ends.
  for (let i = 0; i < o.buds.length; i++) {
    const [x, y] = o.buds[i].split(",").map(Number);
    k.rows(x, y, ["lg", ".G"], { l: C.leafLight, g: C.leaf, G: C.leafDark });
  }
  o.deco(k);
  o.pot(k);
  outline(k.img, OUTLINE);
  return ground(k.img);
}

/** A round glazed pot, 28 px wide, rim at y 106; `c` gives the glaze ramp and the band colours. */
function pot(
  /** @type {ReturnType<typeof canvas>} */ k,
  /** @type {{ l: string, m: string, d: string, band: string, bandDark: string, dot: string }} */ c,
) {
  k.rows(
    18,
    105,
    [
      "...llllllllllllllllllllll...",
      "..lmmmmmmmmmmmmmmmmmmmmmmd..",
      "..lkkkkkkkkkkkkkkkkkkkkkkd..",
      "..dddddddddddddddddddddddd..",
      ".lmmmmmmmmmmmmmmmmmmmmmmmmd.",
      ".lmmmmmmmmmmmmmmmmmmmmmmmmd.",
      ".BBBBBBBBBBBBBBBBBBBBBBBBBb.",
      ".BBoBBBoBBBoBBBoBBBoBBBoBBb.",
      ".BBBBBBBBBBBBBBBBBBBBBBBBBb.",
      ".lmmmmmmmmmmmmmmmmmmmmmmmmd.",
      ".lmmmmmmmmmmmmmmmmmmmmmmmmd.",
      "..lmmmmmmmmmmmmmmmmmmmmmmd..",
      "..lmmmmmmmmmmmmmmmmmmmmmmd..",
      "...mmmmmmmmmmmmmmmmmmmmmd...",
      "...ldddddddddddddddddddd....",
      ".....dddddddddddddddddd.....",
    ],
    { l: c.l, m: c.m, d: c.d, k: C.bark, B: c.band, b: c.bandDark, o: c.dot },
  );
  // A glaze highlight on the upper-left of the belly.
  k.rect(21, 110, 3, 1, c.l);
  k.rect(21, 111, 1, 1, c.l);
}

/** The mai: a gnarled trunk that splits at y ~80 into a round crown of limbs and twigs. */
const MAI_BRANCHES = /** @type {Branch[]} */ ([
  // Gnarled trunk: leans left, kinks right, splits at y ~80.
  {
    pts: [
      [32, 107],
      [30, 100],
      [27, 94],
      [30, 88],
      [34, 83],
      [32, 77],
    ],
    w0: 6,
    w1: 4,
  },
  // Left limb sweeping out and up.
  {
    pts: [
      [31, 80],
      [24, 74],
      [16, 70],
      [10, 62],
      [7, 52],
    ],
    w0: 3,
    w1: 1,
  },
  // Right limb.
  {
    pts: [
      [33, 79],
      [41, 73],
      [49, 67],
      [54, 57],
      [56, 47],
    ],
    w0: 3,
    w1: 1,
  },
  // Central leader to the crown.
  {
    pts: [
      [32, 78],
      [30, 66],
      [33, 54],
      [30, 42],
      [32, 30],
      [30, 18],
      [32, 8],
    ],
    w0: 3,
    w1: 1,
  },
  // Upper left.
  {
    pts: [
      [31, 64],
      [24, 56],
      [18, 46],
      [16, 34],
      [12, 26],
    ],
    w0: 2,
    w1: 1,
  },
  // Upper right.
  {
    pts: [
      [32, 55],
      [40, 47],
      [45, 36],
      [48, 24],
      [50, 16],
    ],
    w0: 2,
    w1: 1,
  },
  // Twigs.
  {
    pts: [
      [16, 70],
      [8, 72],
      [4, 68],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [49, 67],
      [56, 68],
      [60, 63],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [18, 46],
      [10, 42],
      [6, 36],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [45, 36],
      [53, 33],
      [57, 27],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [31, 30],
      [24, 22],
      [21, 12],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [32, 24],
      [39, 16],
      [41, 8],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [24, 74],
      [22, 64],
      [24, 58],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [41, 73],
      [42, 62],
      [38, 56],
    ],
    w0: 1,
    w1: 1,
  },
]);

/** The big yellow apricot blossom tree (hoa mai vàng) in a glazed blue pot. 64 x 128. */
export function drawMai() {
  return blossomTree({
    branches: MAI_BRANCHES,
    bloom: { back: C.mai, petal: C.mai, light: C.maiLight, dark: C.maiDark, heart: C.maiHeart },
    seed: 2027,
    density: 0.9,
    buds: ["9,58", "52,53", "14,30", "47,20", "28,12", "35,46", "20,66", "58,64"],
    deco: (k) => {
      envelope(k, 13, 60);
      envelope(k, 46, 56);
      envelope(k, 26, 36);
      charm(k, 40, 26);
      charm(k, 20, 44);
    },
    pot: (k) =>
      pot(k, {
        l: C.blueLight,
        m: C.blue,
        d: C.blueDark,
        band: C.gold,
        bandDark: C.goldDark,
        dot: C.redDark,
      }),
  });
}

const DAO_BRANCHES = /** @type {Branch[]} */ ([
  // Trunk leaning right, then splitting low into a wide, flat crown.
  {
    pts: [
      [31, 107],
      [33, 100],
      [36, 94],
      [33, 88],
      [29, 84],
      [31, 78],
    ],
    w0: 6,
    w1: 4,
  },
  {
    pts: [
      [30, 82],
      [22, 78],
      [14, 72],
      [8, 64],
      [5, 56],
    ],
    w0: 3,
    w1: 1,
  },
  {
    pts: [
      [32, 81],
      [40, 76],
      [48, 72],
      [55, 64],
      [58, 54],
    ],
    w0: 3,
    w1: 1,
  },
  {
    pts: [
      [31, 78],
      [33, 68],
      [30, 58],
      [33, 46],
      [31, 34],
      [33, 22],
      [31, 10],
    ],
    w0: 3,
    w1: 1,
  },
  {
    pts: [
      [32, 70],
      [24, 62],
      [16, 56],
      [12, 44],
      [9, 34],
    ],
    w0: 2,
    w1: 1,
  },
  {
    pts: [
      [31, 60],
      [40, 52],
      [47, 42],
      [52, 32],
      [53, 22],
    ],
    w0: 2,
    w1: 1,
  },
  {
    pts: [
      [14, 72],
      [7, 75],
      [3, 72],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [48, 72],
      [55, 75],
      [60, 71],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [16, 56],
      [8, 50],
      [5, 44],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [47, 42],
      [55, 40],
      [59, 34],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [32, 40],
      [24, 32],
      [18, 22],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [32, 28],
      [40, 22],
      [43, 12],
    ],
    w0: 1,
    w1: 1,
  },
  {
    pts: [
      [31, 18],
      [25, 12],
      [24, 5],
    ],
    w0: 1,
    w1: 1,
  },
]);

/** The big pink peach blossom tree (hoa đào) in a cream ceramic pot with a blue band. 64 x 128. */
export function drawDao() {
  return blossomTree({
    branches: DAO_BRANCHES,
    bloom: { back: C.dao, petal: C.daoLight, light: C.daoPale, dark: C.daoDark, heart: C.daoHeart },
    seed: 1977,
    density: 0.9,
    buds: ["6,60", "56,58", "10,38", "51,26", "29,8", "18,26", "42,14", "40,62"],
    deco: (k) => {
      envelope(k, 11, 66);
      envelope(k, 50, 62);
      envelope(k, 22, 42);
      envelope(k, 41, 34);
      charm(k, 30, 50);
    },
    pot: (k) =>
      pot(k, {
        l: C.cream,
        m: C.cream,
        d: C.creamDark,
        band: C.blue,
        bandDark: C.blueDark,
        dot: C.cream,
      }),
  });
}

// ---------------------------------------------------------------- kumquat

/** A kumquat tree (cây quất): a round bush with many small orange fruits, a cream pot with a red ribbon. 32 x 48. */
export function drawQuat() {
  const k = canvas(32, 48);
  // Pot: cream ceramic with a red ribbon and a bow at the front.
  k.rows(
    6,
    36,
    [
      "lmmmmmmmmmmmmmmmmmmd",
      ".kkkkkkkkkkkkkkkkkk.",
      ".lmmmmmmmmmmmmmmmmd.",
      ".rRRRRRRRRRRRRRRRRD.",
      ".rRRRRRRRRRRRRRRRRD.",
      "..lmmmmmmmmmmmmmmd..",
      "..lmmmmmmmmmmmmmmd..",
      "...lmmmmmmmmmmmmd...",
      "...dddddddddddddd...",
    ],
    { l: C.cream, m: C.cream, d: C.creamDark, k: C.bark, r: C.redLight, R: C.red, D: C.redDark },
  );
  k.rows(13, 37, ["rr...rr", "rRRgRRD", ".rRgRD.", "..rDD..", "..r.D..", ".rD..D."], {
    r: C.redLight,
    R: C.red,
    D: C.redDark,
    g: C.gold,
  });
  // Short trunk.
  k.rect(15, 32, 3, 4, C.bark);
  k.set(15, 33, C.barkLight);
  // The bush: a round crown, light top-left, dark bottom-right, with leaf texture.
  const leaf = shade3(C.leafLight, C.leaf, C.leafDark, 0.42);
  k.ellipse(16, 19, 12.5, 13, (u, v, x, y) => {
    const base = leaf(u, v);
    if (base === C.leaf && (x * 5 + y * 3) % 11 === 0) return C.leafDark;
    if (base === C.leaf && (x * 3 + y * 7) % 13 === 0 && u + v < 0) return C.leafLight;
    return base;
  });
  // Scalloped leafy edge: small bumps around the crown.
  for (const [x, y, c] of [
    [5, 12, C.leafLight],
    [9, 7, C.leafLight],
    [15, 5, C.leafLight],
    [22, 7, C.leaf],
    [27, 13, C.leaf],
    [28, 22, C.leafDark],
    [25, 29, C.leafDark],
    [4, 22, C.leaf],
    [7, 28, C.leafDark],
  ]) {
    k.ellipse(x, y, 1.6, 1.6, () => c);
  }
  // Fruits: 2 x 2 kumquats, lit top-left.
  const fruit = (/** @type {number} */ x, /** @type {number} */ y) =>
    k.rows(x, y, ["gO", "OD"], { g: C.gold, O: C.orange, D: C.redLight });
  for (const [x, y] of [
    [10, 9],
    [16, 7],
    [21, 10],
    [7, 14],
    [13, 13],
    [19, 14],
    [25, 15],
    [10, 19],
    [16, 18],
    [22, 20],
    [6, 21],
    [13, 24],
    [19, 25],
    [25, 22],
    [9, 27],
    [16, 29],
    [22, 28],
  ]) {
    fruit(x, y);
  }
  // A small red tag hanging from the crown.
  k.rows(23, 30, [".g.", "rrR", "rgR", "RRR"], { g: C.gold, r: C.red, R: C.redDark });
  outline(k.img, OUTLINE);
  return ground(k.img);
}

// ---------------------------------------------------------------- goat mascot (original character)

/**
 * The 2027 mascot, an original Year of the Goat character (Đinh Mùi): a round cream goat standing upright, curled
 * gold horns, floppy ears, a little beard, a red Tết vest with gold trim, holding a lì xì envelope. 32 x 48.
 */
export function drawGoat() {
  const k = canvas(32, 48);
  // Legs and hooves.
  k.rows(10, 40, [".www..www.", ".wws..wws.", ".wws..wws.", "hhhh..hhhh", "hHhh..hHhh"], {
    w: C.wool,
    s: C.woolShade,
    h: C.hoof,
    H: C.eye,
  });
  // Body: a round wool belly under a red vest.
  k.ellipse(15.5, 33, 8, 8, shade3(C.wool, C.wool, C.woolShade, 0.45));
  // Vest: two red panels with a gold trim, open at the front over the wool.
  k.rows(
    8,
    25,
    [
      "..rrrrr...RRRRR...",
      ".rRRRRRg.gRRRRRD..",
      ".rRRRRRg.gRRRRRD..",
      "rRRRRRRg.gRRRRRRD.",
      "rRRoRRRg.gRRRoRRD.",
      "rRRRRRRg.gRRRRRRD.",
      "rRRRRRRg.gRRRRRRD.",
      "rRRRRRRg.gRRRRRRD.",
      ".RRRRRRg.gRRRRRD..",
      ".GGGGGGG.GGGGGGG..",
    ],
    { r: C.redLight, R: C.red, D: C.redDark, g: C.gold, G: C.gold, o: C.goldLight },
  );
  // Gold buttons (knot frogs) on the trim.
  for (const y of [28, 31]) {
    k.set(15, y, C.goldDark);
    k.set(16, y, C.goldDark);
  }
  // Arms: wool sleeves from the vest, dark hooves. The left one holds a red envelope.
  k.rows(4, 27, [".rr", "rRR", "wwW", "wwW", "hh."], {
    r: C.redLight,
    R: C.red,
    w: C.wool,
    W: C.woolShade,
    h: C.hoof,
  });
  k.rows(1, 29, ["rrR", "rgR", "rrR", "DDD"], { r: C.red, R: C.redDark, g: C.gold, D: C.redDark });
  k.rows(25, 27, ["RD.", "RRD", "wwW", "wwW", ".hh"], {
    R: C.red,
    D: C.redDark,
    w: C.wool,
    W: C.woolShade,
    h: C.hoof,
  });
  // Neck shadow under the head.
  k.rect(12, 24, 8, 1, C.woolShade);
  // Head: a big round wool head with a fluffy top.
  k.ellipse(15.5, 15, 7.5, 7, shade3(C.wool, C.wool, C.woolMid, 0.5));
  for (const [x, y] of [
    [11, 8],
    [15, 7],
    [19, 8],
  ]) {
    k.ellipse(x, y, 2.2, 1.8, (u, v) => (u + v < -0.6 ? C.white : C.wool));
  }
  // Floppy ears: cream with a pink inner.
  k.rows(3, 13, ["..www", ".wbbw", "wbbww", "www.."], { w: C.wool, b: C.blush });
  k.rows(24, 13, ["www..", "wbbw.", "wwbbW", "..wWW"], { w: C.wool, b: C.blush, W: C.woolShade });
  // Curled horns: gold, curling back and down on each side of the fluffy top.
  k.rows(4, 3, [".lhhh..", "lh..hh.", "h....hd", "h.l..hd", ".dd.hd.", "...dd.."], {
    l: C.hornLight,
    h: C.horn,
    d: C.hornDark,
  });
  k.rows(21, 3, ["..hhhl.", ".hh..hl", "dh....h", "dh..h.h", ".dh.dd.", "..dd..."], {
    l: C.hornLight,
    h: C.horn,
    d: C.hornDark,
  });
  // Face: eyes with a highlight, blush, a muzzle with a small nose and smile.
  k.rows(11, 14, ["ee....ee", "eE....eE", "........", "b.....bb"], {
    e: C.eye,
    E: C.white,
    b: C.blush,
  });
  k.ellipse(15.5, 18.5, 3.2, 2.2, () => C.skin);
  k.rows(14, 17, ["n..n", ".mm."], { n: C.hornDark, m: C.hornDark });
  // A little beard under the chin.
  k.rows(14, 21, ["wwww", ".ww.", ".wW.", "..W."], { w: C.wool, W: C.woolShade });
  // A tiny red-gold flower pinned by the right horn.
  k.rows(20, 9, [".r.", "rgr", ".r."], { r: C.red, g: C.gold });
  outline(k.img, OUTLINE);
  return ground(k.img);
}

// ---------------------------------------------------------------- five-fruit tray and bánh chưng

/**
 * A low wooden table with a red lacquer tray of five fruits (a pomelo on top, a mango, a dragon fruit, a hand of
 * bananas in front, kumquats) and a square bánh chưng tied with bamboo string beside it. 32 x 48.
 */
export function drawMam() {
  const k = canvas(32, 48);
  // Table: a low wooden table (top seen from above), a dark front band with a gold line, short legs with gold feet.
  k.rows(
    1,
    31,
    [
      ".llllllllllllllllllllllllllll.",
      "lrrrrrrrrrrrrrrrrrrrrrrrrrrrrD",
      "lrrrrrrrrrrrrrrrrrrrrrrrrrrrrD",
      "lrrrrrrrrrrrrrrrrrrrrrrrrrrrrD",
      "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDD",
      "DggggggggggggggggggggggggggggD",
      "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDD",
      ".DDD....................DDD...",
      ".DDD....................DDD...",
      ".ggg....................ggg...",
    ],
    { l: C.woodLight, r: C.wood, D: C.woodDark, g: C.gold },
  );
  // A red lacquer tray seen from above, under the pile.
  k.ellipse(10.5, 27, 10, 3.6, (u, v) => (v < -0.4 ? C.redDark : C.red));
  // The pile, drawn by hand: a pomelo on top, a mango (left), a dragon fruit (right), kumquats, and a hand of
  // bananas curving up across the front.
  k.rows(
    1,
    12,
    [
      ".......tq...........",
      ".....ppPPPq.........",
      "....pPPPPPPq........",
      "...pPPPPPPPPq.......",
      "...pPPPPPPPPq..g....",
      "...pPPPPPPPPPqRRg...",
      "...pPPPPPPPPPqrRRD..",
      ".mmpPPPPPPPPPqRRRRD.",
      "mMMMPPPPPPPPqqgRRRD.",
      "mMMMqPPPPPPqqqRRRgD.",
      "MMMnnqqqqqqkKqRRRDD.",
      "yMnnkKkKqqqKnDDDDyY.",
      "YYy.Kn.Kn...Kn..yYYd",
      "YYYy............yYYd",
      ".YYYyyyyyyyyyyyYYYd.",
      ".dYYdYYdYYdYYdYYYd..",
      "..ddddddddddddddd...",
    ],
    {
      t: C.leafDark,
      p: C.leafLight,
      P: C.leaf,
      q: C.leafDark,
      m: C.gold,
      M: C.orange,
      n: C.redLight,
      R: C.red,
      r: C.redLight,
      D: C.redDark,
      g: C.leafLight,
      k: C.gold,
      K: C.orange,
      y: C.goldLight,
      Y: C.gold,
      d: C.goldDark,
    },
  );
  // The tray's gold rim in front and its foot.
  k.rows(1, 29, [".gggggggggggggggggg.", "..ddddddddddddddddd.", ".......ggggd........"], {
    g: C.gold,
    d: C.goldDark,
  });
  // Bánh chưng: a square green cake on the right, tied with a bamboo string cross, sitting on the table.
  k.rows(
    21,
    22,
    [
      "lllslllsll",
      "lggsgggsgG",
      "ssssssssss",
      "lggsgggsgG",
      "lggsgggsgG",
      "lggsgggsgG",
      "ssssssssss",
      "dddsdddsdd",
      "dddsdddsdd",
      "GGGGGGGGGG",
    ],
    { l: C.leafLight, g: C.leaf, G: C.leafDark, s: C.stringLight, d: C.leafDark },
  );
  k.rows(24, 20, ["s.s", ".s."], { s: C.stringLight });
  outline(k.img, OUTLINE);
  return ground(k.img);
}

// ---------------------------------------------------------------- firecracker string

/**
 * A decorative firecracker string (dây pháo) hanging from a small red pole stand: a gold knot at the top, a braid of
 * red crackers angled out on both sides of a gold cord with gold caps, a gold tassel at the bottom. Decorative only.
 * 32 x 48.
 */
export function drawPhao() {
  const k = canvas(32, 48);
  // Stand: a weighted base, a pole on the left, an arm across the top ending in a gold finial.
  k.rows(2, 43, [".lrrrrrrrrrD.", "lrrrrrrrrrrrD", "DDDDDDDDDDDDD"], {
    l: C.redLight,
    r: C.red,
    D: C.redDark,
  });
  k.rect(7, 4, 2, 39, C.redDark);
  k.rect(7, 4, 1, 39, C.red);
  k.rows(6, 1, [".gg.", "glgd", ".dd."], { g: C.gold, l: C.goldLight, d: C.goldDark });
  k.rect(9, 5, 17, 2, C.redDark);
  k.rect(9, 5, 17, 1, C.red);
  k.rows(26, 4, ["gg", "gd", "dd"], { g: C.gold, d: C.goldDark });
  // Hanging cord and a decorative gold knot.
  k.rect(19, 7, 1, 2, C.goldDark);
  k.rows(17, 9, ["..g..", ".gdg.", "gd.dg", ".gdg.", "..g.."], { g: C.gold, d: C.goldDark });
  // The braid: pairs of crackers, each a red tube 2 px tall with a lit top, tilted down and out, gold caps outside.
  for (let i = 0; i < 9; i++) {
    const y = 14 + i * 3;
    k.rows(13, y, ["Gllll..", "GrrrrR.", ".DDDDD."], {
      G: C.gold,
      l: C.redLight,
      r: C.red,
      R: C.redDark,
      D: C.redDark,
    });
    k.rows(20, y + 1, ["..llllG", ".rrrrRG", ".DDDDD."], {
      G: C.gold,
      l: C.redLight,
      r: C.red,
      R: C.redDark,
      D: C.redDark,
    });
  }
  // Central gold cord through the braid.
  k.rect(19, 14, 2, 28, C.goldDark);
  k.rect(19, 14, 1, 28, C.gold);
  // Tassel: a red cap and a gold fringe.
  k.rows(17, 41, [".rRr.", "ggggd", "gdgdd", "g.g.d"], {
    r: C.red,
    R: C.redDark,
    g: C.gold,
    d: C.goldDark,
  });
  outline(k.img, OUTLINE);
  return ground(k.img);
}

export const TET_KEYS = {
  "decor.tet.mai": drawMai,
  "decor.tet.dao": drawDao,
  "decor.tet.quat": drawQuat,
  "decor.tet.goat": drawGoat,
  "decor.tet.mam": drawMam,
  "decor.tet.phao": drawPhao,
};

/** Review floors: the light wood floor and the dark New Year night floor, with their tile line colours. */
const FLOORS = [
  { fill: "#eadfca", line: "#d8c9ae" },
  { fill: "#3e4f78", line: "#4462b5" },
];

/** A review sheet: every sprite at 1x and 3x, on a light floor band and a dark floor band, with 32 px tile lines. */
export function previewSheet() {
  const imgs = Object.values(TET_KEYS).map((f) => f());
  const pad = 8;
  const scale = 3;
  const w = imgs.reduce((s, i) => s + i.w + pad + i.w * scale + pad * 2, pad);
  const band = Math.max(...imgs.map((i) => i.h)) * scale + pad * 2;
  const sheet = create(w, band * FLOORS.length);
  FLOORS.forEach((floor, f) => {
    const top = band * f;
    fillRect(sheet, 0, top, w, band, floor.fill);
    const bottom = top + band - pad;
    let x = pad;
    for (const img of imgs) {
      for (const s of [1, scale]) {
        // Tile grid under the sprite: one floor tile per 32 px column at the footprint row(s).
        for (let ty = 0; ty < Math.floor(img.h / 32); ty++) {
          for (let tx = 0; tx < img.w / 32; tx++) {
            const gx = x + tx * 32 * s;
            const gy = bottom - (ty + 1) * 32 * s;
            fillRect(sheet, gx, gy, 32 * s, 1, floor.line);
            fillRect(sheet, gx, gy, 1, 32 * s, floor.line);
          }
        }
        blit(sheet, s === 1 ? img : scaleNearest(img, s), x, bottom - img.h * s);
        x += img.w * s + pad;
      }
      x += pad;
    }
  });
  return sheet;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const out = process.argv.includes("--out")
    ? resolve(process.argv[process.argv.indexOf("--out") + 1])
    : resolve(root, ".cache/sprites/tet-preview.png");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodePng(previewSheet()));
  console.log(`tet: preview ${out}`);
  if (process.argv.includes("--export")) {
    const dir = resolve(root, "assets/art/export");
    for (const [key, draw] of Object.entries(TET_KEYS)) {
      writeFileSync(resolve(dir, `${key}.png`), encodePng(draw()));
      console.log(`tet: ${key}.png`);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
