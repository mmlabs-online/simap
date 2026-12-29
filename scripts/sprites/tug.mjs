// The tug-of-war art (LAY-07 *Tug-of-war machine*, GAM-18, GAM-19, SIM-291): the 2 x 1 machine (64 x 48, 16 px
// headroom), free and busy with each opponent's face on its screen, and the five opponents as 64 x 64 frames on one
// sheet. Opponents face left, towards the member. Pixels are drawn by code; every colour is a style guide section 3
// colour and each silhouette gets the 1 px outline `#2a3140`.
// Run `node scripts/sprites/tug.mjs [--export]`: writes review images to .cache/sprites/tug-*.png, and with --export
// the machine PNGs to assets/art/export/ and the opponent sheet to public/sprites/tug.png.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { drawText } from "./font.mjs";
import { encodePng } from "./png.mjs";
import { blit, create, fillRect, outline, rgba, scaleNearest } from "./raster.mjs";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
export const OUTLINE = "#2a3140";

/** Side of one opponent frame; mirrors `TUG_POSE_SIZE`. */
export const POSE_SIZE = 64;
/** Rows where the rope meets the left edge of every frame, outline included; mirrors `TUG_ROPE_ROWS`. */
export const ROPE_ROWS = /** @type {const} */ ([32, 37]);
/** The same rows in the win and lose frames, where the rope lies on the floor; mirrors `TUG_ROPE_FLOOR_ROWS`. */
export const FLOOR_ROWS = /** @type {const} */ ([56, 61]);
/** Columns of the sheet. */
export const SHEET_COLS = 8;

/** @typedef {{w:number,h:number,data:Uint8Array}} Img */
/** @typedef {[number, number]} Pt */
/** @typedef {{m:string, l:string, d:string, line:string}} Tone */
/** @typedef {(x:number, y:number) => boolean} Shape */

// ---------------------------------------------------------------------------
// Drawing kit
// ---------------------------------------------------------------------------

/** Filled ellipse, turned by `deg` degrees (clockwise on screen). @returns {Shape} */
function E(
  /** @type {number} */ cx,
  /** @type {number} */ cy,
  /** @type {number} */ rx,
  /** @type {number} */ ry,
  deg = 0,
) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return (x, y) => {
    const u = (x - cx) * c + (y - cy) * s;
    const v = -(x - cx) * s + (y - cy) * c;
    return (u / rx) ** 2 + (v / ry) ** 2 <= 1;
  };
}

/** A tube through the points, its radius going from `r0` to `r1`. @param {Pt[]} pts @returns {Shape} */
function T(pts, /** @type {number} */ r0, r1 = r0) {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const total = lens.reduce((n, l) => n + l, 0) || 1;
  return (x, y) => {
    let done = 0;
    for (let i = 0; i < lens.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const l2 = lens[i] ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2));
      const r = r0 + ((done + t * lens[i]) / total) * (r1 - r0);
      if (Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) <= r) return true;
      done += lens[i];
    }
    return false;
  };
}

/** Filled polygon (even-odd). @param {Pt[]} pts @returns {Shape} */
function P(pts) {
  return (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
}

/** A pose frame being drawn. */
function frame() {
  const img = create(POSE_SIZE, POSE_SIZE);
  const painted = (/** @type {number} */ x, /** @type {number} */ y) =>
    x >= 0 && y >= 0 && x < img.w && y < img.h && img.data[(y * img.w + x) * 4 + 3] !== 0;
  const set = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ hex) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
    img.data.set(rgba(hex), (y * img.w + x) * 4);
  };

  /**
   * One part of a body: the union of `shapes`, filled with a highlight on its top and left edge and a shade on its
   * bottom and right edge, and parted from what is already there by a line in the tone's line colour.
   * @param {Tone} tone @param {Shape[]} shapes
   */
  const part = (tone, ...shapes) => {
    const inside = (/** @type {number} */ x, /** @type {number} */ y) =>
      x >= 1 && x <= 61 && y >= 1 && y <= 60 && shapes.some((s) => s(x, y));
    const line = [];
    const fill = [];
    for (let y = 0; y < img.h; y++) {
      for (let x = 0; x < img.w; x++) {
        if (inside(x, y)) {
          const dark = !inside(x + 1, y + 1) || !inside(x, y + 2) || !inside(x + 2, y);
          const light = !inside(x - 1, y - 1) || !inside(x, y - 1);
          fill.push([x, y, dark ? tone.d : light ? tone.l : tone.m]);
        } else if (
          painted(x, y) &&
          (inside(x - 1, y) || inside(x + 1, y) || inside(x, y - 1) || inside(x, y + 1))
        ) {
          line.push([x, y, tone.line]);
        }
      }
    }
    for (const [x, y, hex] of [...line, ...fill]) set(x, y, hex);
  };

  /** Paints `shapes` only over pixels that are already drawn: stripes, muzzles, bellies. */
  const mark = (/** @type {string} */ hex, /** @type {Shape[]} */ ...shapes) => {
    for (let y = 0; y < img.h; y++) {
      for (let x = 0; x < img.w; x++) {
        if (painted(x, y) && shapes.some((s) => s(x, y))) set(x, y, hex);
      }
    }
  };

  /** Hand-drawn rows with their top left corner at (x0, y0); `.` is skipped. */
  const dots = (
    /** @type {number} */ x0,
    /** @type {number} */ y0,
    /** @type {string[]} */ rows,
  ) => {
    rows.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (ch !== ".") set(x0 + i, y0 + j, DOT[/** @type {keyof typeof DOT} */ (ch)]);
      }),
    );
  };

  /**
   * The rope: 4 px thick, from the left edge (flat there, so the sheet can continue it) through `pts`, which give the
   * x and the top row of the rope.
   * @param {number} start the top row of the rope at the left edge @param {Pt[]} pts
   */
  const ropeFrom = (start, pts) => {
    const all = /** @type {Pt[]} */ ([[0, start], [3, start], ...pts]);
    for (let i = 1; i < all.length; i++) {
      const [ax, ay] = all[i - 1];
      const [bx, by] = all[i];
      for (let x = ax; x <= bx; x++) {
        const top = Math.round(ay + ((by - ay) * (x - ax)) / (bx - ax || 1));
        set(x, top, "#ead9c0");
        set(x, top + 1, x % 4 === 1 ? "#a5805c" : "#cdb995");
        set(x, top + 2, x % 4 === 0 ? "#a5805c" : "#cdb995");
        set(x, top + 3, "#a5805c");
      }
    }
  };

  /** The taut rope of a match. @param {Pt[]} pts */
  const rope = (...pts) => ropeFrom(ROPE_ROWS[0] + 1, pts);
  /** The slack rope of a finished match. @param {Pt[]} pts */
  const floorRope = (...pts) => ropeFrom(FLOOR_ROWS[0] + 1, pts);

  return { img, part, mark, dots, rope, floorRope, set };
}

/** Colours of the hand-drawn rows. */
const DOT = {
  k: "#262b33", // eyes, mouth line
  w: "#ffffff", // glint, teeth
  r: "#a8343c", // mouth
  p: "#e8b8a0", // tongue, inner ear
  c: "#f3e6d0", // cream
  o: "#a86d36", // cat line
  g: "#337a4d", // dragon line
  l: "#7cc893", // dragon lid
  y: "#f2c14e", // gold
  e: "#7d8896", // grey line
};

/** @typedef {ReturnType<typeof frame>} Frame */

// ---------------------------------------------------------------------------
// Cat
// ---------------------------------------------------------------------------

const CAT = { m: "#c98a4b", l: "#d29a62", d: "#a86d36", line: "#a86d36" };
const CAT_FAR = { m: "#a86d36", l: "#a86d36", d: "#a86d36", line: "#3a2a20" };
const CREAM = { m: "#f3e6d0", l: "#fffaf2", d: "#e8b8a0", line: "#a86d36" };

/** The head, its centre at (x, y): two pointed ears, eyes, a cream muzzle, whiskers. */
function catHead(
  /** @type {Frame} */ f,
  /** @type {number} */ x,
  /** @type {number} */ y,
  { eyes = "open", mouth = "shut", ears = "up" } = {},
) {
  if (ears === "up") {
    f.part(
      CAT,
      P([
        [x - 10.5, y - 2],
        [x - 9.5, y - 13],
        [x - 1, y - 7],
      ]),
    );
    f.part(
      CAT,
      P([
        [x + 1, y - 7],
        [x + 9.5, y - 13],
        [x + 10.5, y - 2],
      ]),
    );
  } else {
    // Flat: out to the sides.
    f.part(
      CAT,
      P([
        [x - 5, y - 8],
        [x - 15, y - 7],
        [x - 9, y + 1],
      ]),
    );
    f.part(
      CAT,
      P([
        [x + 5, y - 8],
        [x + 15, y - 7],
        [x + 9, y + 1],
      ]),
    );
  }
  f.part(CAT, E(x, y, 10.5, 9));
  if (ears === "up") {
    f.dots(x - 8, y - 10, ["p..", "pp.", "ppp"]);
    f.dots(x + 6, y - 10, ["..p", ".pp", "ppp"]);
  }
  // Forehead stripes.
  f.mark(
    CAT.d,
    T(
      [
        [x, y - 9],
        [x, y - 5],
      ],
      0.6,
    ),
  );
  f.mark(
    CAT.d,
    T(
      [
        [x - 4, y - 8],
        [x - 3, y - 6],
      ],
      0.6,
    ),
    T(
      [
        [x + 4, y - 8],
        [x + 3, y - 6],
      ],
      0.6,
    ),
  );
  f.mark(CREAM.m, E(x - 1, y + 4.5, 6, 3.6));
  if (eyes === "open") {
    f.dots(x - 6, y - 2, ["wk", "kk", "kk"]);
    f.dots(x + 3, y - 2, ["wk", "kk", "kk"]);
  } else if (eyes === "shut") {
    f.dots(x - 7, y - 1, ["k..k", ".kk."]);
    f.dots(x + 3, y - 1, ["k..k", ".kk."]);
  } else if (eyes === "happy") {
    f.dots(x - 7, y - 1, [".kk.", "k..k"]);
    f.dots(x + 3, y - 1, [".kk.", "k..k"]);
  }
  // Whiskers, kept inside the head.
  for (const [dx, dy] of [
    [-10, 2],
    [-9, 5],
    [6, 2],
    [5, 5],
  ]) {
    for (let i = 0; i < 3; i++) f.set(x + dx + i + 0.4, y + dy, "#fffaf2");
  }
  if (mouth === "shut") f.dots(x - 3, y + 2, [".rr.", ".kk.", "k..k"]);
  else if (mouth === "grin") f.dots(x - 4, y + 2, ["..rr..", "kkkkkk", ".krrk.", "..kk.."]);
  else if (mouth === "frown") f.dots(x - 3, y + 2, [".rr.", "....", ".kk.", "k..k"]);
  else if (mouth === "yawn") {
    f.dots(x - 5, y + 1, [
      "...rr....",
      ".kkkkkkk.",
      "kkwrrrwkk",
      "krrrrrrrk",
      "krrrrrrrk",
      "krrpppprk",
      ".kppppkk.",
      "..kkkk...",
    ]);
  }
}

/** A striped tail through `pts`. @param {Frame} f @param {Pt[]} pts */
function catTail(f, pts) {
  f.part(CAT, T(pts, 3, 2.6));
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const n = Math.hypot(bx - ax, by - ay) || 1;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const px = -(by - ay) / n;
    const py = (bx - ax) / n;
    f.mark(
      CAT.d,
      T(
        [
          [mx - px * 3, my - py * 3],
          [mx + px * 3, my + py * 3],
        ],
        0.9,
      ),
    );
  }
}

/** A hind paw on the floor. */
const catFoot = (/** @type {Frame} */ f, /** @type {number} */ x) =>
  f.part(CREAM, E(x, 58.4, 4.8, 2.4));

/** The pulling cat: leaning back, both paws on the rope. `s` shifts the lean for the second frame. */
function catPull(/** @type {Frame} */ f, /** @type {number} */ s) {
  catTail(f, [
    [46, 55],
    [54, 56],
    [58, 50],
    [57 + s, 43],
    [53 + s, 40],
  ]);
  // Far leg, braced further forward, and far arm.
  f.part(
    CAT_FAR,
    T(
      [
        [40 + s, 52],
        [33, 50],
        [30 - s, 58],
      ],
      3.8,
      3,
    ),
  );
  f.part(
    CAT_FAR,
    T(
      [
        [40 + s, 44],
        [30 + s, 36],
      ],
      2.8,
      2.6,
    ),
  );
  f.rope([18 + s, 33], [28 + s, 33], [33 + s, 34]);
  // Body, tipped back, and belly.
  f.part(
    CAT,
    T(
      [
        [40 + s, 52],
        [44 + s * 2, 43],
      ],
      8,
      7.5,
    ),
  );
  f.mark(CREAM.m, E(37 + s, 48, 3.5, 7.5, 24));
  f.mark(
    CAT.d,
    T(
      [
        [52 + s, 45],
        [47 + s, 46],
      ],
      0.8,
    ),
    T(
      [
        [51 + s, 50],
        [46 + s, 50],
      ],
      0.8,
    ),
  );
  // Near leg, braced.
  f.part(
    CAT,
    T(
      [
        [42 + s, 53],
        [31, 52],
        [21 + s * 2, 58],
      ],
      5,
      3,
    ),
  );
  catFoot(f, 19.5 + s * 2);
  catHead(f, 44 + s * 2, 34, { mouth: "shut" });
  // Near arm, over the chest, and the paws round the rope.
  f.part(
    CAT,
    T(
      [
        [43 + s, 46],
        [34 + s, 44],
        [26 + s, 37],
      ],
      3.4,
      2.8,
    ),
  );
  f.part(CREAM, E(30 + s, 35.5, 3.2, 3.4));
  f.part(CREAM, E(23 + s, 35.5, 3.6, 3.6));
  f.dots(21 + s, 37, ["o.o"]);
}

/** Yawning, upright: the warning before a nap. */
function catYawn(/** @type {Frame} */ f) {
  catTail(f, [
    [42, 55],
    [50, 58],
    [59, 57],
  ]);
  f.part(
    CAT_FAR,
    T(
      [
        [34, 43],
        [24, 47],
        [20, 49],
      ],
      2.8,
    ),
  );
  f.rope([6, 36], [12, 45], [17, 49], [24, 48], [28, 46]);
  f.part(CREAM, E(20, 49.5, 3.4, 3.4));
  f.part(CAT, E(37, 49, 9.5, 10.5));
  f.mark(CREAM.m, E(35, 51, 5, 8));
  catFoot(f, 31);
  catFoot(f, 44);
  catHead(f, 37, 33, { eyes: "shut", mouth: "yawn", ears: "flat" });
  // One paw at the mouth.
  f.part(
    CAT,
    T(
      [
        [45, 49],
        [49, 44],
        [44, 41],
      ],
      3.4,
      2.8,
    ),
  );
  f.part(CREAM, E(43, 40.5, 3.6, 3.4));
}

/** Asleep: a curled loaf with the head on the floor and the tail round it. */
function catNap(/** @type {Frame} */ f) {
  f.rope([5, 37], [8, 44], [11, 52], [14, 56], [24, 56]);
  f.part(CAT, E(39, 49, 18, 11.5));
  for (const x of [34, 42, 50])
    f.mark(
      CAT.d,
      T(
        [
          [x, 37],
          [x + 3, 46],
        ],
        1.1,
      ),
    );
  catHead(f, 23, 49, { eyes: "shut" });
  catTail(f, [
    [55, 50],
    [56, 57],
    [46, 58],
    [33, 58],
  ]);
}

/** Both arms up, tail straight up. */
function catWin(/** @type {Frame} */ f) {
  catTail(f, [
    [40, 55],
    [52, 54],
    [58, 46],
    [58, 17],
  ]);
  f.floorRope([24, 57]);
  f.part(
    CAT,
    T(
      [
        [30, 51],
        [27, 58],
      ],
      4,
      3.4,
    ),
  );
  f.part(
    CAT,
    T(
      [
        [38, 51],
        [41, 58],
      ],
      4,
      3.4,
    ),
  );
  catFoot(f, 25);
  catFoot(f, 43);
  f.part(CAT, E(34, 47, 8.5, 9.5));
  f.mark(CREAM.m, E(34, 48, 4.5, 7));
  f.part(
    CAT,
    T(
      [
        [29, 43],
        [19, 36],
        [16, 24],
      ],
      3.4,
      3,
    ),
  );
  f.part(
    CAT,
    T(
      [
        [39, 43],
        [48, 36],
        [49, 24],
      ],
      3.4,
      3,
    ),
  );
  f.part(CREAM, E(16, 22.5, 4, 4));
  f.part(CREAM, E(49, 22.5, 4, 4));
  catHead(f, 33, 32, { eyes: "happy", mouth: "grin" });
}

/** Sat down hard: legs out in front, ears down. */
function catLose(/** @type {Frame} */ f) {
  catTail(f, [
    [45, 56],
    [54, 58],
    [59, 56],
    [59, 52],
  ]);
  f.part(
    CAT_FAR,
    T(
      [
        [40, 53],
        [28, 52],
        [19, 55],
      ],
      3.6,
      3,
    ),
  );
  f.part(CREAM, E(17, 54.5, 2.6, 3.8));
  f.floorRope([22, 57]);
  f.part(CAT, E(41, 50, 9, 10));
  f.mark(CREAM.m, E(38, 50, 4.5, 8));
  f.part(
    CAT,
    T(
      [
        [40, 56],
        [28, 57],
        [17, 57.5],
      ],
      4.2,
      3,
    ),
  );
  f.part(CREAM, E(14.5, 56, 3, 4.6));
  catHead(f, 41, 37, { eyes: "shut", mouth: "frown", ears: "flat" });
  f.part(
    CAT,
    T(
      [
        [47, 47],
        [51, 54],
        [49, 58],
      ],
      3.2,
      2.8,
    ),
  );
  f.part(CREAM, E(49, 58, 3.6, 2.8));
}

// ---------------------------------------------------------------------------
// Elephant
// ---------------------------------------------------------------------------

const ELE = { m: "#9aa2ad", l: "#b9c0ca", d: "#7d8896", line: "#4a515d" };
const ELE_FAR = { m: "#7d8896", l: "#7d8896", d: "#7d8896", line: "#4a515d" };
const IVORY = { m: "#fff6d8", l: "#fffaf2", d: "#d4b46a", line: "#4a515d" };

/** A pillar leg from hip to foot, with three toe nails. */
function eleLeg(
  /** @type {Frame} */ f,
  /** @type {Tone} */ tone,
  /** @type {Pt[]} */ pts,
  { nails = true } = {},
) {
  const [x, y] = pts[pts.length - 1];
  f.part(
    tone,
    T(pts, 4.8, 4.2),
    P([
      [x - 5, y - 3],
      [x + 5, y - 3],
      [x + 5, y + 3],
      [x - 5, y + 3],
    ]),
  );
  if (nails)
    for (const dx of [-4, -1, 2]) f.dots(Math.round(x) + dx, Math.round(y) + 1, ["cc", "cc"]);
}

/** Head with its centre at (x, y): domed brow, small eye. */
function eleHead(
  /** @type {Frame} */ f,
  /** @type {number} */ x,
  /** @type {number} */ y,
  eyes = "open",
) {
  f.part(ELE, E(x, y, 10, 11), E(x - 2, y - 5, 7, 7), E(x + 4, y - 6, 6, 6));
  if (eyes === "open") f.dots(x - 5, y - 3, ["wk", "kk", "kk"]);
  else if (eyes === "shut") f.dots(x - 6, y - 2, ["k..k", ".kk."]);
  else if (eyes === "happy") f.dots(x - 6, y - 2, [".kk.", "k..k"]);
  else if (eyes === "angry") f.dots(x - 7, y - 5, ["kk...", "..kkk", "..wk.", "..kk."]);
}

const eleTusk = (/** @type {Frame} */ f, /** @type {Pt[]} */ pts) =>
  f.part(IVORY, T(pts, 2.2, 0.8));

/** The pulling elephant: feet down, trunk straight out holding the rope. */
function elePull(/** @type {Frame} */ f, /** @type {number} */ s) {
  // Tail, far legs.
  f.part(
    ELE,
    T(
      [
        [57 + s, 30],
        [60, 37],
        [59, 47],
      ],
      1.6,
      1.2,
    ),
  );
  f.part(
    ELE_FAR,
    T(
      [
        [59, 46],
        [59, 50],
      ],
      2.2,
    ),
  );
  eleLeg(f, ELE_FAR, [
    [38, 42],
    [36 - s, 57],
  ]);
  eleLeg(f, ELE_FAR, [
    [49 + s, 42],
    [47, 57],
  ]);
  f.part(ELE, E(42 + s, 35, 17, 14.5));
  eleLeg(f, ELE, [
    [32 + s, 41],
    [28 - s * 2, 57],
  ]);
  eleLeg(f, ELE, [
    [53 + s, 40],
    [55, 57],
  ]);
  f.rope([9, 33]);
  eleHead(f, 28 + s, 23);
  // Trunk, down from the face and straight out to the rope, the tip curled under it.
  f.part(
    ELE,
    T(
      [
        [23 + s, 27],
        [20 + s, 34],
        [15 + s, 35],
        [8 + s, 35],
        [6 + s, 39],
        [9 + s, 42],
      ],
      4.6,
      2.4,
    ),
  );
  f.mark(
    ELE.d,
    T(
      [
        [15 + s, 30],
        [15 + s, 40],
      ],
      0.5,
    ),
    T(
      [
        [11 + s, 30],
        [11 + s, 40],
      ],
      0.5,
    ),
  );
  eleTusk(f, [
    [25 + s, 34],
    [22 + s, 42],
    [15 + s, 46],
  ]);
  f.part(ELE, E(38 + s, 27, 8.5, 12.5, -12), E(39 + s, 21, 7, 7));
  f.mark("#e8b8a0", E(39 + s, 28, 4.5, 8.5, -12));
}

/** The warning before it gets heavier: a front foot high to stamp, ears spread, the trunk wound round the rope. */
function eleHeavier(/** @type {Frame} */ f) {
  f.part(
    ELE,
    T(
      [
        [56, 34],
        [60, 30],
        [59, 20],
      ],
      1.6,
      1.2,
    ),
  );
  eleLeg(f, ELE_FAR, [
    [38, 44],
    [37, 57],
  ]);
  eleLeg(f, ELE_FAR, [
    [49, 44],
    [47, 57],
  ]);
  // Far ear, spread.
  f.part(ELE_FAR, E(16, 14, 9, 11, -25));
  f.part(ELE, E(42, 37, 18, 14.5, -8));
  eleLeg(f, ELE, [
    [53, 42],
    [55, 57],
  ]);
  // Front leg lifted, knee forward, foot well off the floor.
  eleLeg(f, ELE, [
    [33, 42],
    [17, 42],
    [16, 47],
  ]);
  f.rope([9, 33], [14, 33]);
  f.part(ELE, E(42, 18, 13, 15, 20), E(36, 12, 9, 9));
  f.mark("#e8b8a0", E(43, 19, 8, 11, 20));
  eleHead(f, 26, 22, "angry");
  f.part(
    ELE,
    T(
      [
        [20, 26],
        [18, 33],
        [13, 35],
      ],
      4.6,
      3.4,
    ),
  );
  // Two turns round the rope and the tip under it.
  f.part(
    ELE,
    T(
      [
        [13, 31],
        [11, 39],
      ],
      2.4,
    ),
  );
  f.part(
    ELE,
    T(
      [
        [8, 31],
        [6, 39],
        [8, 42],
        [11, 42],
      ],
      2.3,
      1.8,
    ),
  );
  eleTusk(f, [
    [23, 33],
    [20, 38],
    [15, 40],
  ]);
}

/** Trunk raised high, trumpeting. */
function eleWin(/** @type {Frame} */ f) {
  f.part(
    ELE,
    T(
      [
        [56, 30],
        [60, 22],
        [57, 14],
      ],
      1.6,
      1.2,
    ),
  );
  eleLeg(f, ELE_FAR, [
    [36, 42],
    [33, 57],
  ]);
  eleLeg(f, ELE_FAR, [
    [48, 42],
    [46, 57],
  ]);
  f.floorRope([26, 57]);
  f.part(ELE, E(42, 36, 18, 14.5));
  eleLeg(f, ELE, [
    [30, 42],
    [24, 57],
  ]);
  eleLeg(f, ELE, [
    [53, 41],
    [55, 57],
  ]);
  eleHead(f, 26, 24, "happy");
  f.part(
    IVORY,
    T(
      [
        [19, 33],
        [13, 35],
        [10, 30],
      ],
      2.2,
      0.8,
    ),
  );
  f.part(
    ELE,
    T(
      [
        [19, 27],
        [12, 27],
        [8, 20],
        [9, 11],
        [15, 8],
      ],
      4.6,
      2.6,
    ),
  );
  f.mark(
    ELE.d,
    T(
      [
        [5, 22],
        [13, 20],
      ],
      0.5,
    ),
    T(
      [
        [5, 16],
        [13, 16],
      ],
      0.5,
    ),
  );
  f.part(ELE, E(37, 26, 9, 13, -20), E(38, 19, 8, 8));
  f.mark("#e8b8a0", E(38, 26, 5, 8.5, -20));
  // Sound of the trumpet.
  f.dots(19, 3, ["y..", ".y.", "..y"]);
  f.dots(14, 1, ["y", "y", "y"]);
  f.dots(20, 10, ["yyy"]);
}

/** Sat back on its haunches, front legs out, trunk and ear hanging. */
function eleLose(/** @type {Frame} */ f) {
  f.part(
    ELE,
    T(
      [
        [56, 55],
        [60, 58],
      ],
      1.6,
      1.4,
    ),
  );
  f.floorRope([22, 57]);
  eleLeg(f, ELE_FAR, [
    [36, 46],
    [24, 57],
  ]);
  f.part(ELE, E(45, 44, 13.5, 15, 25));
  eleLeg(f, ELE, [
    [34, 40],
    [33, 49],
    [28, 57],
  ]);
  eleLeg(
    f,
    ELE,
    [
      [50, 52],
      [43, 56],
    ],
    { nails: false },
  );
  f.dots(38, 53, ["cc", "..", "cc", "..", "cc"]);
  eleHead(f, 27, 31, "shut");
  eleTusk(f, [
    [23, 40],
    [19, 46],
    [14, 47],
  ]);
  f.part(
    ELE,
    T(
      [
        [20, 34],
        [15, 41],
        [14, 51],
        [10, 57],
        [5, 56],
        [4, 52],
      ],
      4.6,
      1.8,
    ),
  );
  f.part(ELE, E(38, 40, 7.5, 13, 8));
  f.mark("#e8b8a0", E(38, 42, 3.8, 9, 8));
}

// ---------------------------------------------------------------------------
// Buffalo
// ---------------------------------------------------------------------------

const BUF = { m: "#4a515d", l: "#7d8896", d: "#353b45", line: "#262b33" };
const BUF_FAR = { m: "#353b45", l: "#353b45", d: "#353b45", line: "#262b33" };
const MUZZLE = { m: "#9aa2ad", l: "#b9c0ca", d: "#7d8896", line: "#262b33" };
const HORN = { m: "#d8d3ca", l: "#f6f5f2", d: "#c3bdb2", line: "#262b33" };

/** A leg with a dark cloven hoof at its last point. */
function bufLeg(/** @type {Frame} */ f, /** @type {Tone} */ tone, /** @type {Pt[]} */ pts) {
  f.part(tone, T(pts, 4.6, 2.8));
  const [x, y] = pts[pts.length - 1];
  f.part(
    { m: "#262b33", l: "#3a4250", d: "#262b33", line: "#262b33" },
    P([
      [x - 3, y - 1.5],
      [x + 3, y - 1.5],
      [x + 4, y + 3],
      [x - 4.5, y + 3],
    ]),
  );
}

/** The crescent horns, by their two paths from the forehead to the tips. */
function bufHorns(/** @type {Frame} */ f, /** @type {Pt[]} */ front, /** @type {Pt[]} */ back) {
  f.part(HORN, T(back, 3, 0.8));
  f.part(HORN, T(front, 3, 0.8));
}

/** A head with its forehead at (x, y) and the broad muzzle at (mx, my). */
function bufHead(
  /** @type {Frame} */ f,
  /** @type {number} */ x,
  /** @type {number} */ y,
  /** @type {number} */ mx,
  /** @type {number} */ my,
  eyes = "open",
  mry = 5.5,
) {
  // Ear.
  f.part(
    BUF,
    T(
      [
        [x + 5, y],
        [x + 12, y + 3],
      ],
      3,
      1.5,
    ),
  );
  f.part(
    BUF,
    E(x, y, 8, 8),
    T(
      [
        [x, y],
        [mx, my],
      ],
      6.5,
      5,
    ),
  );
  f.part(MUZZLE, E(mx, my, 7, mry));
  f.dots(mx - 5, my - 1, ["kk", "kk"]);
  f.dots(mx + 1, my - 1, ["kk", "kk"]);
  // Curly forelock.
  f.mark("#262b33", E(x - 1, y - 6, 5, 3));
  if (eyes === "open") f.dots(x - 1, y - 3, ["www.", "wkkw", ".kkw"]);
  else if (eyes === "shut") f.dots(x - 3, y, ["k..k", ".kk."]);
  else if (eyes === "happy") f.dots(x - 3, y, [".kk.", "k..k"]);
  else if (eyes === "angry") f.dots(x - 4, y - 2, ["ee...", "..eee", "..wk.", "..kk."]);
}

/** The strap round the chest that the rope is tied to, from the withers to the brisket. */
function bufCollar(/** @type {Frame} */ f, /** @type {Pt[]} */ strap, /** @type {Pt} */ knot) {
  f.part({ m: "#d64a52", l: "#e86a5a", d: "#a8343c", line: "#262b33" }, T(strap, 1.9));
  f.part(
    { m: "#f2c14e", l: "#fff6d8", d: "#d4b46a", line: "#262b33" },
    E(knot[0], knot[1], 2.6, 2.6),
  );
}

/** The pulling buffalo: head high and free, legs braced, the rope tied to the chest collar. */
function bufPull(/** @type {Frame} */ f, /** @type {number} */ s) {
  f.part(
    BUF,
    T(
      [
        [56 + s, 34],
        [60, 40],
        [59, 50],
      ],
      1.4,
      1,
    ),
  );
  f.part(BUF_FAR, E(59, 52, 2, 3.5));
  bufLeg(f, BUF_FAR, [
    [37, 44],
    [30 - s, 58],
  ]);
  bufLeg(f, BUF_FAR, [
    [50 + s, 44],
    [46, 58],
  ]);
  f.part(BUF, E(47 + s, 39, 13, 11.5), E(36 + s, 36, 13, 13.5));
  bufLeg(f, BUF, [
    [53 + s, 42],
    [56, 50],
    [53, 58],
  ]);
  bufLeg(f, BUF, [
    [34 + s, 44],
    [24 - s * 2, 58],
  ]);
  f.rope([26 + s, 33]);
  bufCollar(
    f,
    [
      [33 + s, 23],
      [27 + s, 35],
      [30 + s, 47],
    ],
    [27 + s, 35],
  );
  bufHorns(
    f,
    [
      [17 + s, 17],
      [9 + s, 18],
      [5 + s, 16],
      [6 + s, 13.5],
    ],
    [
      [24 + s, 17],
      [33 + s, 18],
      [37 + s, 16],
      [36 + s, 13.5],
    ],
  );
  bufHead(f, 21 + s, 22, 12 + s, 27.5, "open", 4.6);
}

/** The warning before the yank: head down, horns forward, the hump highest, a front hoof raised. */
function bufYank(/** @type {Frame} */ f) {
  f.part(
    BUF,
    T(
      [
        [57, 35],
        [61, 27],
        [56, 19],
      ],
      1.4,
      1,
    ),
  );
  f.part(BUF_FAR, E(55, 18, 2.5, 3.5, -40));
  bufLeg(f, BUF_FAR, [
    [33, 42],
    [25, 57],
  ]);
  bufLeg(f, BUF_FAR, [
    [50, 42],
    [50, 57],
  ]);
  f.part(BUF, E(49, 37, 11.5, 11.5), E(33, 31, 14, 15, -20));
  bufLeg(f, BUF, [
    [53, 42],
    [58, 50],
    [56, 57],
  ]);
  // Raised hoof, pawing.
  bufLeg(f, BUF, [
    [37, 39],
    [30, 47],
    [40, 49],
  ]);
  f.rope([22, 33]);
  f.part(
    BUF,
    T(
      [
        [28, 32],
        [18, 46],
      ],
      8,
      7,
    ),
  );
  bufCollar(
    f,
    [
      [27, 24],
      [23, 35],
      [27, 47],
    ],
    [23, 35],
  );
  bufHorns(
    f,
    [
      [15, 47],
      [8, 48],
      [3, 47],
      [2, 44],
    ],
    [
      [22, 43],
      [15, 40.5],
      [7, 41],
      [3, 38.5],
    ],
  );
  bufHead(f, 18, 49, 11, 55, "angry");
  // Snort.
  f.dots(2, 58, ["cc", "cc"]);
}

/** Head thrown up, front hooves off the ground. */
function bufWin(/** @type {Frame} */ f) {
  f.part(
    BUF,
    T(
      [
        [55, 42],
        [60, 36],
        [59, 28],
      ],
      1.4,
      1,
    ),
  );
  f.part(BUF_FAR, E(59, 27, 2, 3.5));
  bufLeg(f, BUF_FAR, [
    [45, 46],
    [41, 57],
  ]);
  f.floorRope([26, 57]);
  bufLeg(f, BUF_FAR, [
    [34, 35],
    [21, 35],
    [20, 43],
  ]);
  f.part(BUF, E(47, 43, 11, 11), E(36, 32, 11.5, 14, 38));
  bufLeg(f, BUF, [
    [50, 46],
    [56, 51],
    [52, 57],
  ]);
  bufLeg(f, BUF, [
    [35, 39],
    [24, 44],
    [26, 51],
  ]);
  bufCollar(
    f,
    [
      [39, 20],
      [29, 26],
      [28, 40],
    ],
    [29, 27],
  );
  bufHorns(
    f,
    [
      [22, 10],
      [15, 11],
      [11, 8],
      [12, 4],
    ],
    [
      [29, 11],
      [37, 12],
      [42, 8],
      [40, 4],
    ],
  );
  bufHead(f, 26, 17, 17, 16, "happy");
}

/** On its knees, muzzle on the ground. */
function bufLose(/** @type {Frame} */ f) {
  f.part(
    BUF,
    T(
      [
        [55, 28],
        [60, 36],
        [59, 47],
      ],
      1.4,
      1,
    ),
  );
  f.part(BUF_FAR, E(59, 49, 2, 3.5));
  bufLeg(f, BUF_FAR, [
    [50, 38],
    [47, 57],
  ]);
  f.floorRope([30, 57]);
  f.part(BUF, E(48, 34, 11.5, 12.5), E(36, 42, 14, 12, 30));
  bufLeg(f, BUF, [
    [52, 38],
    [57, 48],
    [53, 57],
  ]);
  // Front legs folded under.
  bufLeg(f, BUF, [
    [38, 46],
    [31, 57],
    [42, 57],
  ]);
  bufCollar(
    f,
    [
      [34, 33],
      [27, 45],
      [32, 54],
    ],
    [27, 46],
  );
  bufHorns(
    f,
    [
      [17, 43],
      [9, 43],
      [5, 40],
      [6, 36],
    ],
    [
      [24, 43],
      [32, 43],
      [36, 39],
      [35, 35],
    ],
  );
  bufHead(f, 21, 49, 12, 55, "shut");
}

// ---------------------------------------------------------------------------
// Monkey
// ---------------------------------------------------------------------------

const MONKEY = { m: "#a5805c", l: "#c9a27a", d: "#a86d36", line: "#3a2a20" };
const MONKEY_FAR = { m: "#a86d36", l: "#a86d36", d: "#a86d36", line: "#3a2a20" };
const FACE = { m: "#f3e6d0", l: "#fffaf2", d: "#e8b8a0", line: "#3a2a20" };

/** Head with its centre at (x, y): round ears at the sides and a cream face. */
function monkeyHead(
  /** @type {Frame} */ f,
  /** @type {number} */ x,
  /** @type {number} */ y,
  { eyes = "open", mouth = "shut" } = {},
) {
  for (const s of [-1, 1]) {
    f.part(MONKEY, E(x + s * 11, y, 5, 5.5));
    f.part(FACE, E(x + s * 11.5, y, 2.6, 3));
  }
  f.part(
    MONKEY,
    E(x, y - 1, 9.5, 9.5),
    T(
      [
        [x, y - 9],
        [x - 3, y - 12],
      ],
      1.6,
      0.8,
    ),
  );
  f.part(FACE, E(x - 3.5, y - 1.5, 4, 4), E(x + 3.5, y - 1.5, 4, 4), E(x, y + 4, 7, 4.8));
  if (eyes === "open") {
    f.dots(x - 5, y - 3, ["wk", "kk", "kk"]);
    f.dots(x + 3, y - 3, ["wk", "kk", "kk"]);
  } else if (eyes === "shut") {
    f.dots(x - 6, y - 2, ["k..k", ".kk."]);
    f.dots(x + 2, y - 2, ["k..k", ".kk."]);
  } else if (eyes === "happy") {
    f.dots(x - 6, y - 2, [".kk.", "k..k"]);
    f.dots(x + 2, y - 2, [".kk.", "k..k"]);
  } else if (eyes === "angry") {
    f.dots(x - 6, y - 4, ["kk..", "..kk", ".wk.", ".kk."]);
    f.dots(x + 2, y - 4, ["..kk", "kk..", ".wk.", ".kk."]);
  }
  f.dots(x - 2, y + 2, ["o..o"]);
  if (mouth === "shut") f.dots(x - 3, y + 5, ["k....k", ".kkkk."]);
  else if (mouth === "grin") f.dots(x - 4, y + 4, ["kkkkkkkk", "kwwwwwwk", ".krrrrk.", "..kkkk.."]);
  else if (mouth === "ooh") f.dots(x - 2, y + 4, [".kk.", "krrk", "krrk", ".kk."]);
  else if (mouth === "frown") f.dots(x - 3, y + 5, [".kkkk.", "k....k"]);
}

/** A thin limb, ending in a cream hand or foot. */
function monkeyLimb(
  /** @type {Frame} */ f,
  /** @type {Tone} */ tone,
  /** @type {Pt[]} */ pts,
  end = [3.2, 3],
) {
  f.part(tone, T(pts, 2.8, 2.2));
  const [x, y] = pts[pts.length - 1];
  f.part(FACE, E(x, y, end[0], end[1]));
}

const monkeyTail = (/** @type {Frame} */ f, /** @type {Pt[]} */ pts) =>
  f.part(MONKEY, T(pts, 2.4, 1.6));

/** The pulling monkey: long arms straight, leaning back. */
function monkeyPull(/** @type {Frame} */ f, /** @type {number} */ s) {
  monkeyTail(f, [
    [46, 54],
    [54, 57],
    [59, 52],
    [57, 46],
    [53, 42],
    [53, 37],
    [57, 33],
    [60, 35 + s],
  ]);
  monkeyLimb(
    f,
    MONKEY_FAR,
    [
      [42 + s, 52],
      [33, 48],
      [29 - s, 58],
    ],
    [4.2, 2.6],
  );
  f.rope([17 + s, 33], [26 + s, 33], [30, 33]);
  monkeyLimb(f, MONKEY_FAR, [
    [40 + s, 42],
    [28 + s, 36],
  ]);
  f.part(
    MONKEY,
    T(
      [
        [41 + s, 52],
        [43 + s * 2, 43],
      ],
      7.5,
      6.5,
    ),
  );
  f.mark(FACE.m, E(39 + s, 48, 3.5, 6.5, 20));
  monkeyLimb(
    f,
    MONKEY,
    [
      [43 + s, 53],
      [31, 52],
      [21 - s * 0, 58],
    ],
    [4.5, 2.8],
  );
  monkeyHead(f, 43 + s * 2, 32);
  monkeyLimb(f, MONKEY, [
    [41 + s, 45],
    [33 + s, 42],
    [20 + s * 2, 36],
  ]);
  f.dots(18 + s * 2, 37, ["o.o"]);
}

/** The warning before a burst: a deep crouch, knees out, tail straight up, hands far apart on the rope. */
function monkeyBurst(/** @type {Frame} */ f) {
  monkeyTail(f, [
    [50, 52],
    [58, 47],
    [58, 30],
    [57, 12],
    [53, 8],
  ]);
  f.rope([12, 33], [22, 34], [29, 34]);
  monkeyLimb(f, MONKEY_FAR, [
    [40, 50],
    [28, 46],
    [25, 36],
  ]);
  f.part(MONKEY, E(47, 51, 10, 8));
  // Near leg, knee out to the side.
  monkeyLimb(
    f,
    MONKEY,
    [
      [46, 54],
      [57, 46],
      [53, 58],
    ],
    [4.6, 2.8],
  );
  monkeyLimb(
    f,
    MONKEY,
    [
      [41, 52],
      [28, 45],
      [25, 58],
    ],
    [4.6, 2.8],
  );
  monkeyLimb(
    f,
    MONKEY,
    [
      [41, 52],
      [30, 54],
      [19, 52],
      [11, 37],
    ],
    [3.6, 3.6],
  );
  monkeyHead(f, 43, 43, { eyes: "angry", mouth: "ooh" });
}

/** Leaping with both arms up, one foot on the floor. */
function monkeyWin(/** @type {Frame} */ f) {
  monkeyTail(f, [
    [41, 41],
    [50, 44],
    [58, 40],
    [59, 32],
    [54, 28],
    [56, 23],
    [60, 24],
  ]);
  f.floorRope([23, 57]);
  monkeyLimb(
    f,
    MONKEY,
    [
      [36, 41],
      [31, 49],
      [33, 58],
    ],
    [4.2, 2.6],
  );
  monkeyLimb(
    f,
    MONKEY,
    [
      [40, 40],
      [50, 49],
      [56, 50],
    ],
    [3, 4],
  );
  f.part(
    MONKEY,
    T(
      [
        [37, 41],
        [34, 30],
      ],
      7,
      6,
    ),
  );
  f.mark(FACE.m, E(35, 36, 4, 6.5));
  monkeyLimb(
    f,
    MONKEY,
    [
      [29, 31],
      [17, 24],
      [12, 10],
    ],
    [3.8, 3.8],
  );
  monkeyLimb(
    f,
    MONKEY,
    [
      [39, 31],
      [50, 23],
      [53, 9],
    ],
    [3.8, 3.8],
  );
  monkeyHead(f, 33, 20, { eyes: "happy", mouth: "grin" });
}

/** Flat on its belly, arms stretched towards the rope. */
function monkeyLose(/** @type {Frame} */ f) {
  monkeyTail(f, [
    [52, 52],
    [58, 48],
    [57, 42],
    [52, 41],
    [50, 45],
  ]);
  f.floorRope([10, 57]);
  monkeyLimb(
    f,
    MONKEY_FAR,
    [
      [46, 54],
      [52, 57],
      [59, 55],
    ],
    [2.8, 3.2],
  );
  f.part(MONKEY, E(41, 53.5, 13, 7));
  monkeyHead(f, 27, 47, { eyes: "shut", mouth: "frown" });
  monkeyLimb(
    f,
    MONKEY,
    [
      [36, 55],
      [22, 58],
      [7, 57],
    ],
    [4, 3],
  );
  monkeyLimb(
    f,
    MONKEY,
    [
      [47, 56],
      [52, 58],
      [57, 58],
    ],
    [3, 2.6],
  );
}

// ---------------------------------------------------------------------------
// Dragon
// ---------------------------------------------------------------------------

const DRAGON = { m: "#4ea56b", l: "#7cc893", d: "#337a4d", line: "#337a4d" };
const DRAGON_FAR = { m: "#337a4d", l: "#337a4d", d: "#337a4d", line: "#3a2a20" };
const BELLY = { m: "#f2c14e", l: "#ffd966", d: "#d4b46a", line: "#337a4d" };
const WING = { m: "#d64a52", l: "#e86a5a", d: "#a8343c", line: "#3a2a20" };
const WING_FAR = { m: "#a8343c", l: "#a8343c", d: "#a8343c", line: "#3a2a20" };

/**
 * A bat wing: the membrane stretched from the shoulder over the wrist and the finger tips, scalloped between them,
 * with the bones on top.
 * @param {Frame} f @param {Pt} root @param {Pt} wrist @param {Pt[]} tips @param {Pt} heel
 */
function wing(f, root, wrist, tips, heel, tone = WING) {
  /** @type {Pt[]} */
  const edge = [root, wrist];
  const all = [...tips, heel];
  all.forEach((tip, i) => {
    edge.push(tip);
    const next = all[i + 1];
    // The scallop: the middle of two tips, drawn in towards the wrist.
    if (next)
      edge.push([
        (tip[0] + next[0]) / 2 + (wrist[0] - (tip[0] + next[0]) / 2) * 0.3,
        (tip[1] + next[1]) / 2 + (wrist[1] - (tip[1] + next[1]) / 2) * 0.3,
      ]);
  });
  f.part(tone, P(edge));
  for (const tip of tips.slice(1)) f.mark("#a8343c", T([wrist, tip], 0.6));
  f.part(tone === WING ? DRAGON : DRAGON_FAR, T([root, wrist, tips[0]], 2, 1));
}

/**
 * The head with the back of its skull at (x, y), facing left; `tilt` turns the snout up (degrees), `jaw` opens it.
 */
function dragonHead(
  /** @type {Frame} */ f,
  /** @type {number} */ x,
  /** @type {number} */ y,
  { tilt = 0, jaw = 0, eyes = "open" } = {},
) {
  const turn = (/** @type {number} */ deg) => {
    const c = Math.cos((deg * Math.PI) / 180);
    const s = Math.sin((deg * Math.PI) / 180);
    return (/** @type {number} */ dx, /** @type {number} */ dy) =>
      /** @type {Pt} */ ([x + dx * c - dy * s, y + dx * s + dy * c]);
  };
  const up = turn(tilt);
  const low = turn(tilt - jaw);
  const horn = turn(tilt / 3);
  const HORNS = { m: "#fff6d8", l: "#fffaf2", d: "#d4b46a", line: "#3a2a20" };
  f.part(HORNS, T([horn(2, -5), horn(8, -10), horn(14, -10)], 2.3, 0.7));
  if (jaw) {
    f.part(WING_FAR, P([up(-2, 2), up(-16, 3), low(-14, 4), low(0, 5)]));
    f.part(DRAGON, T([low(-1, 4), low(-13, 5)], 3, 2.2));
    const [tx, ty] = up(-13, 3);
    f.dots(Math.round(tx), Math.round(ty) + 1, ["w.w", "w.."]);
  }
  f.part(DRAGON, E(x, y, 7.5, 7), T([up(-2, 1), up(-14, 1)], 5, 3.8), E(...up(-13, 0), 4.6, 4.4));
  f.part(HORNS, T([horn(-2, -6), horn(2, -12), horn(8, -14)], 2.3, 0.7));
  const [nx, ny] = up(-14, -1);
  f.dots(Math.round(nx) - 1, Math.round(ny), ["kk", "kk"]);
  const [ex, ey] = up(-3, -2);
  const [a, b] = [Math.round(ex) - 2, Math.round(ey) - 2];
  if (eyes === "open") f.dots(a, b, ["yyyy", "ykwy", "ykky"]);
  else if (eyes === "angry") f.dots(a, b - 1, ["gg...", "yggg.", "yykg.", ".yyy."]);
  else if (eyes === "shut") f.dots(a - 1, b, ["lllll", "kk.kk", ".kkk.", "lllll"]);
  else if (eyes === "x") f.dots(a, b, ["kwk", "wkw", "kwk"]);
  else if (eyes === "happy") f.dots(a - 1, b + 1, [".kkk.", "k...k"]);
  if (!jaw) {
    f.mark("#262b33", T([up(-16, 3), up(-4, 4)], 0.5));
    const [tx, ty] = up(-12, 4);
    f.dots(Math.round(tx), Math.round(ty), ["w..w"]);
  }
}

/** Gold spikes along the back. @param {Frame} f @param {Pt[]} at */
function spikes(f, at) {
  for (const [x, y] of at)
    f.part(
      BELLY,
      P([
        [x - 2.5, y + 1],
        [x + 3.5, y - 4],
        [x + 2.5, y + 3],
      ]),
    );
}

/** The tail through `pts`, ending in a red arrow point at `tip`. @param {Frame} f @param {Pt[]} pts @param {Pt[]} tip */
function dragonTail(f, pts, tip) {
  f.part(WING, P(tip));
  f.part(DRAGON, T(pts, 5, 1.8));
}

/** A hind leg to the floor with two claws. */
function dragonLeg(/** @type {Frame} */ f, /** @type {Tone} */ tone, /** @type {Pt[]} */ pts) {
  const [x, y] = pts[pts.length - 1];
  f.part(tone, T(pts, 5.2, 3), E(x - 2, y + 0.5, 4.5, 2.4));
  f.dots(Math.round(x) - 7, Math.round(y) + 1, ["cc.cc", "c..c."]);
}

/** A fore arm ending in a clawed hand. */
function dragonArm(/** @type {Frame} */ f, /** @type {Tone} */ tone, /** @type {Pt[]} */ pts) {
  const [x, y] = pts[pts.length - 1];
  f.part(tone, T(pts, 3.4, 2.4), E(x, y, 3.2, 3.2));
  f.dots(Math.round(x) - 3, Math.round(y) + 2, ["c.c.c"]);
}

/** Body and belly, centred at (x, y) and leaning by `deg`. */
function dragonBody(
  /** @type {Frame} */ f,
  /** @type {number} */ x,
  /** @type {number} */ y,
  deg = 15,
) {
  f.part(DRAGON, E(x, y, 10, 12.5, deg));
  f.part(BELLY, E(x - 5, y + 1, 4.6, 10, deg));
  for (const dy of [-4, 0, 4])
    f.mark(
      "#d4b46a",
      T(
        [
          [x - 10, y + dy + 1],
          [x, y + dy],
        ],
        0.5,
      ),
    );
}

/** The pulling dragon: claws on the rope, wings half open. */
function dragonPull(/** @type {Frame} */ f, /** @type {number} */ s) {
  wing(
    f,
    [40 + s, 34],
    [47 + s, 20],
    [
      [55 + s, 9],
      [60, 19],
      [60, 31],
    ],
    [46 + s, 40],
    WING,
  );
  dragonTail(
    f,
    [
      [45, 52],
      [54, 57],
      [59, 51],
      [57, 44],
    ],
    [
      [52, 46],
      [56, 36],
      [61, 45],
    ],
  );
  spikes(f, [
    [47 + s, 38],
    [49 + s, 46],
  ]);
  dragonLeg(f, DRAGON_FAR, [
    [40 + s, 48],
    [34, 52],
    [33 - s, 58],
  ]);
  dragonArm(f, DRAGON_FAR, [
    [36 + s, 36],
    [31 + s, 38],
    [27 + s, 35],
  ]);
  f.rope([18 + s, 33], [30 + s, 33]);
  f.part(
    DRAGON,
    T(
      [
        [31 + s * 2, 22],
        [37 + s, 28],
        [38 + s, 38],
      ],
      5,
      6.5,
    ),
  );
  dragonBody(f, 40 + s, 44, 18);
  f.mark(
    BELLY.m,
    T(
      [
        [27 + s * 2, 25],
        [33 + s, 31],
        [33 + s, 37],
      ],
      2,
    ),
  );
  dragonLeg(f, DRAGON, [
    [43 + s, 51],
    [32, 52],
    [25 - s * 2, 58],
  ]);
  dragonHead(f, 30 + s * 2, 22);
  dragonArm(f, DRAGON, [
    [39 + s, 37],
    [30 + s, 43],
    [20 + s * 2, 36],
  ]);
}

/** The warning before a yank: the neck coiled far back, the wings folded flat. */
function dragonYank(/** @type {Frame} */ f) {
  dragonTail(
    f,
    [
      [46, 55],
      [54, 57],
      [58, 55],
      [60, 52],
    ],
    [
      [56, 53],
      [61, 43],
      [61, 55],
    ],
  );
  // The wing folded flat along the back.
  f.part(
    WING,
    P([
      [41, 37],
      [50, 36],
      [58, 46],
      [60, 53],
      [53, 48],
      [46, 47],
    ]),
  );
  spikes(f, [
    [50, 43],
    [52, 50],
  ]);
  dragonLeg(f, DRAGON_FAR, [
    [42, 50],
    [37, 54],
    [36, 58],
  ]);
  dragonArm(f, DRAGON_FAR, [
    [36, 42],
    [27, 42],
    [22, 36],
  ]);
  f.rope([14, 33], [24, 34]);
  dragonBody(f, 43, 46, 28);
  // An S: out of the chest, forward, then back up and over.
  f.part(
    DRAGON,
    T(
      [
        [40, 40],
        [34, 33],
        [39, 27],
        [50, 26],
        [52, 19],
        [46, 15],
      ],
      6.5,
      4.5,
    ),
  );
  f.mark(
    BELLY.m,
    T(
      [
        [36, 40],
        [30, 33],
        [36, 25],
        [44, 22],
      ],
      1.5,
    ),
  );
  spikes(f, [
    [50, 28],
    [55, 19],
  ]);
  dragonLeg(f, DRAGON, [
    [45, 52],
    [34, 51],
    [24, 58],
  ]);
  dragonHead(f, 43, 15, { tilt: -18, eyes: "angry" });
  dragonArm(f, DRAGON, [
    [40, 41],
    [30, 47],
    [17, 36],
  ]);
}

/** The warning before a nap: the head up in a yawn, the wings hanging to the ground. */
function dragonYawn(/** @type {Frame} */ f) {
  wing(
    f,
    [42, 34],
    [52, 30],
    [
      [60, 40],
      [61, 52],
      [57, 60],
    ],
    [44, 46],
    WING,
  );
  dragonTail(
    f,
    [
      [44, 55],
      [34, 58],
      [24, 58],
      [16, 57],
    ],
    [
      [18, 53],
      [7, 58],
      [18, 61],
    ],
  );
  f.rope([6, 36], [11, 42], [18, 46], [28, 45]);
  dragonLeg(f, DRAGON_FAR, [
    [40, 50],
    [37, 54],
    [36, 58],
  ]);
  f.part(
    DRAGON,
    T(
      [
        [30, 18],
        [37, 28],
        [39, 40],
      ],
      5,
      6.5,
    ),
  );
  dragonBody(f, 40, 45, 4);
  f.mark(
    BELLY.m,
    T(
      [
        [28, 22],
        [34, 30],
        [34, 40],
      ],
      2,
    ),
  );
  dragonLeg(f, DRAGON, [
    [46, 52],
    [50, 55],
    [46, 58],
  ]);
  dragonHead(f, 29, 18, { tilt: 52, jaw: 50, eyes: "shut" });
  dragonArm(f, DRAGON, [
    [38, 37],
    [33, 46],
    [27, 46],
  ]);
  // The near wing, drooping in front of the flank.
  wing(
    f,
    [43, 36],
    [52, 38],
    [
      [57, 49],
      [53, 60],
      [45, 60],
    ],
    [42, 46],
    WING,
  );
}

/** The warning before a burst: rearing up, both wings fully spread, the tail up. */
function dragonBurst(/** @type {Frame} */ f) {
  wing(
    f,
    [32, 29],
    [21, 9],
    [
      [3, 2],
      [3, 15],
      [8, 27],
    ],
    [30, 39],
    WING_FAR,
  );
  wing(
    f,
    [42, 29],
    [50, 9],
    [
      [61, 2],
      [61, 17],
      [58, 31],
    ],
    [45, 41],
    WING,
  );
  dragonTail(
    f,
    [
      [44, 52],
      [53, 55],
      [57, 48],
      [55, 40],
    ],
    [
      [50, 42],
      [54, 31],
      [60, 41],
    ],
  );
  dragonLeg(f, DRAGON_FAR, [
    [40, 47],
    [44, 53],
    [43, 58],
  ]);
  dragonArm(f, DRAGON_FAR, [
    [34, 33],
    [24, 30],
    [21, 36],
  ]);
  f.rope([14, 33], [23, 34]);
  f.part(
    DRAGON,
    T(
      [
        [31, 15],
        [36, 22],
        [37, 33],
      ],
      5,
      6.5,
    ),
  );
  dragonBody(f, 37, 40, 0);
  f.mark(
    BELLY.m,
    T(
      [
        [29, 18],
        [33, 25],
        [32, 34],
      ],
      2,
    ),
  );
  dragonLeg(f, DRAGON, [
    [38, 48],
    [31, 53],
    [32, 58],
  ]);
  dragonHead(f, 30, 15, { tilt: -8, eyes: "angry" });
  dragonArm(f, DRAGON, [
    [37, 33],
    [27, 42],
    [13, 36],
  ]);
}

/** Wings spread and a small flame. */
function dragonWin(/** @type {Frame} */ f) {
  wing(
    f,
    [43, 32],
    [50, 14],
    [
      [61, 5],
      [61, 20],
      [59, 33],
    ],
    [46, 43],
    WING,
  );
  dragonTail(
    f,
    [
      [45, 54],
      [54, 57],
      [59, 51],
      [57, 45],
    ],
    [
      [52, 47],
      [56, 37],
      [61, 46],
    ],
  );
  f.floorRope([26, 57]);
  dragonLeg(f, DRAGON_FAR, [
    [40, 48],
    [35, 53],
    [34, 58],
  ]);
  dragonArm(f, DRAGON_FAR, [
    [36, 36],
    [28, 33],
    [26, 25],
  ]);
  f.part(
    DRAGON,
    T(
      [
        [37, 23],
        [40, 30],
        [40, 38],
      ],
      5,
      6.5,
    ),
  );
  dragonBody(f, 41, 43, 6);
  f.mark(
    BELLY.m,
    T(
      [
        [34, 27],
        [36, 33],
        [36, 37],
      ],
      2,
    ),
  );
  dragonLeg(f, DRAGON, [
    [44, 50],
    [34, 53],
    [27, 58],
  ]);
  dragonHead(f, 36, 22, { tilt: 12, jaw: 30, eyes: "happy" });
  dragonArm(f, DRAGON, [
    [40, 37],
    [33, 45],
    [27, 40],
  ]);
  // The flame, out of the mouth.
  const flame = (/** @type {string} */ hex, /** @type {Pt[]} */ pts) =>
    f.part({ m: hex, l: hex, d: hex, line: "#a8343c" }, P(pts));
  flame("#e86a5a", [
    [19, 19],
    [13, 12],
    [2, 8],
    [7, 14],
    [2, 17],
    [8, 19],
    [3, 25],
    [13, 23],
  ]);
  flame("#f2c14e", [
    [19, 19],
    [13, 15],
    [6, 13],
    [10, 17],
    [6, 19],
    [12, 20],
  ]);
}

/** On its back, feet in the air, wings flat on the floor. */
function dragonLose(/** @type {Frame} */ f) {
  dragonTail(
    f,
    [
      [50, 54],
      [57, 54],
      [59, 48],
      [57, 43],
    ],
    [
      [53, 45],
      [57, 36],
      [61, 44],
    ],
  );
  f.part(
    WING,
    P([
      [30, 53],
      [61, 54],
      [56, 60],
      [50, 57],
      [44, 60],
      [38, 57],
      [31, 60],
    ]),
  );
  f.floorRope([24, 57]);
  f.part(DRAGON, E(43, 50, 13, 9));
  f.part(BELLY, E(43, 46.5, 12, 5.5));
  for (const x of [39, 44, 49])
    f.mark(
      "#d4b46a",
      T(
        [
          [x, 40],
          [x, 52],
        ],
        0.5,
      ),
    );
  // Legs and arms sticking up, apart from each other.
  for (const [hip, knee, foot] of /** @type {[Pt, Pt, Pt][]} */ ([
    [
      [53, 46],
      [58, 37],
      [55, 28],
    ],
    [
      [48, 44],
      [49, 34],
      [44, 28],
    ],
  ])) {
    f.part(DRAGON, T([hip, knee, foot], 3.8, 2.6), E(foot[0], foot[1], 3.6, 3));
    f.dots(Math.round(foot[0]) - 5, Math.round(foot[1]) - 2, ["cc", "..", "cc"]);
  }
  dragonArm(f, DRAGON, [
    [38, 45],
    [36, 38],
    [33, 34],
  ]);
  dragonHead(f, 23, 53, { tilt: -4, eyes: "x" });
  // Tongue out.
  f.dots(9, 58, ["ppp", "pp."]);
}

/** Asleep: lying with its head on its claws, a wing over it. */
function dragonNap(/** @type {Frame} */ f) {
  f.rope([5, 36], [8, 43], [10, 50], [13, 56], [24, 56]);
  f.part(DRAGON, E(40, 48, 17, 12.5));
  spikes(f, [
    [50, 39],
    [55, 46],
  ]);
  f.part(
    DRAGON,
    T(
      [
        [31, 48],
        [25, 49],
      ],
      6.5,
      6,
    ),
  );
  dragonArm(f, DRAGON, [
    [35, 56],
    [22, 58],
    [13, 57],
  ]);
  dragonHead(f, 28, 48, { tilt: -4, eyes: "shut" });
  dragonTail(
    f,
    [
      [55, 50],
      [56, 57],
      [50, 58],
      [44, 58],
    ],
    [
      [45, 54],
      [35, 58],
      [45, 61],
    ],
  );
  wing(
    f,
    [33, 42],
    [44, 29],
    [
      [57, 36],
      [60, 48],
      [52, 54],
    ],
    [35, 50],
    WING,
  );
}

// ---------------------------------------------------------------------------
// Machine
// ---------------------------------------------------------------------------

/** The five faces on the busy screen, 16 x 14: each has one strong mark and is drawn on its own, not scaled down. */
const FACES = /** @type {Record<string, string[]>} */ ({
  // Two pointed ears.
  cat: [
    ".K............K.",
    "KOK..........KOK",
    "KOPK........KPOK",
    "KOPOKKKKKKKKOPOK",
    "KOOOOOOOOOOOOOOK",
    "KOOOOOOOOOOOOOOK",
    "KOOKKOOOOOOKKOOK",
    "KOOKKOOOOOOKKOOK",
    "KOOOOCCPPCCOOOOK",
    "KWWOCCCKKCCCOWWK",
    "KOOOCCKCCKCCOOOK",
    ".KOOOCCCCCCOOOK.",
    "..KKOOOOOOOOKK..",
    "....KKKKKKKK....",
  ],
  // Wide crescent horns.
  buffalo: [
    "K..............K",
    "KHK..........KHK",
    "KHHK........KHHK",
    ".KHHHKKKKKKHHHK.",
    "..KHHBBBBBBHHK..",
    "...KKBBBBBBKK...",
    "..KBBBBBBBBBBK..",
    "..KBWKBBBBKWBK..",
    "..KBBBBBBBBBBK..",
    "..KMMMMMMMMMMK..",
    ".KMMKKMMMMKKMMK.",
    ".KMMKKMMMMKKMMK.",
    "..KMMMMMMMMMMK..",
    "...KKKKKKKKKK...",
  ],
  // Round ears at the sides.
  monkey: [
    ".....KKKKKK.....",
    "....KNNNNNNK....",
    "...KNNNNNNNNK...",
    "KKKNCCNNNNCCNKKK",
    "KCKCCCCNNCCCCKCK",
    "KCKCKKCCCCKKCKCK",
    "KCKCKKCCCCKKCKCK",
    "KKKCCCCCCCCCCKKK",
    "..KCCCKCCKCCCK..",
    "..KCCCCCCCCCCK..",
    "..KCKCCCCCCKCK..",
    "...KCKKKKKKCK...",
    "....KCCCCCCK....",
    ".....KKKKKK.....",
  ],
  // Wide ears and a trunk.
  elephant: [
    "...KKKKKKKKKK...",
    ".KKGGGGGGGGGGKK.",
    "KGGKGGGGGGGGKGGK",
    "KGPKGGGGGGGGKPGK",
    "KPPKGKKGGKKGKPPK",
    "KPPKGKKGGKKGKPPK",
    "KGPKGGGGGGGGKPGK",
    "KGGKHHGGGGHHKGGK",
    ".KKKHKGGGGKHKKK.",
    "....KKGGGGKK....",
    ".....KGGGGK.....",
    ".....KGGGGKKK...",
    "......KGGGGGK...",
    ".......KKKKK....",
  ],
  // Horns and a long snout.
  dragon: [
    "KK............KK",
    "KHK..........KHK",
    ".KHHK......KHHK.",
    "..KHHKKKKKKHHK..",
    "..KKDDDDDDDDKK..",
    ".KDDDDDDDDDDDDK.",
    ".KDYKDDDDDDKYDK.",
    ".KDYKDDDDDDKYDK.",
    ".KKDDDDDDDDDDKK.",
    "...KDDDDDDDDK...",
    "..KDDKDDDDKDDK..",
    "..KDDDDDDDDDDK..",
    "...KWKWKKWKWK...",
    "....KKKKKKKK....",
  ],
});

const FACE_COLOURS = /** @type {Record<string, string>} */ ({
  K: "#262b33",
  W: "#ffffff",
  O: "#c98a4b",
  P: "#e8b8a0",
  C: "#f3e6d0",
  H: "#fff6d8",
  B: "#4a515d",
  M: "#b9c0ca",
  N: "#a5805c",
  G: "#9aa2ad",
  D: "#4ea56b",
  Y: "#f2c14e",
});

/**
 * The 2 x 1 machine: an upright cabinet with a screen, a lamp and a button, and a rope reel beside it. With no
 * opponent it is free (lamp off, a rope with its centre marker on the screen); with one it is busy (lamp raised and
 * lit, the opponent's face on the screen). Nothing else differs, so it does not jump on the map.
 * @param {string | null} opponent @returns {Img}
 */
export function drawMachine(opponent = null) {
  if (opponent !== null && !Object.hasOwn(FACES, opponent))
    throw new Error(`tug: no face ${opponent}`);
  const img = create(64, 48);
  // Inclusive ranges, canvas px.
  const box = (
    /** @type {number} */ x0,
    /** @type {number} */ y0,
    /** @type {number} */ x1,
    /** @type {number} */ y1,
    /** @type {string} */ hex,
  ) => fillRect(img, x0, y0, x1 - x0 + 1, y1 - y0 + 1, hex);

  // The cabinet: its top seen from above, the upright front, the sloped console and the plinth.
  box(6, 6, 35, 9, "#7d98e3");
  box(5, 10, 36, 31, "#5a7bd6");
  box(34, 10, 36, 31, "#4462b5");
  box(5, 10, 36, 10, "#4462b5");
  box(3, 32, 38, 36, "#7d98e3");
  box(3, 37, 38, 37, "#4462b5");
  box(5, 38, 36, 44, "#5a7bd6");
  box(34, 38, 36, 44, "#4462b5");
  box(5, 45, 36, 46, "#262b33");
  // Screen, 24 x 18, in its frame.
  box(7, 11, 34, 30, "#262b33");
  // The one big button and the coin slot.
  box(26, 31, 29, 31, "#e86a5a");
  box(25, 32, 30, 33, "#e86a5a");
  box(24, 34, 31, 35, "#d64a52");
  box(25, 36, 30, 36, "#a8343c");
  box(9, 34, 16, 34, "#262b33");
  // A gold band and a panel on the plinth.
  box(9, 40, 32, 42, "#f2c14e");
  box(9, 42, 32, 42, "#d4b46a");

  // The rope reel: two round wooden flanges on a trestle, the rope wound between them, and its end hanging to the
  // floor towards the cabinet, with a red marker.
  const disc = (/** @type {number} */ cx) => {
    [1, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 1].forEach((half, i) => {
      const w = Math.min(half, 2);
      const y = 25 + i + (i > 6 ? 2 : 0);
      box(cx - w, y, cx + w, y, "#c98a4b");
      box(cx + w, y, cx + w, y, "#a86d36");
    });
    box(cx - 2, 32, cx + 2, 33, "#c98a4b");
    box(cx + 2, 32, cx + 2, 33, "#a86d36");
    box(cx - 1, 31, cx, 33, "#3a2a20");
  };
  box(43, 40, 45, 45, "#a86d36");
  box(55, 40, 57, 45, "#a86d36");
  box(41, 45, 60, 46, "#a86d36");
  // The coil, round: light on top, shaded below, parted into turns.
  box(44, 27, 56, 39, "#cdb995");
  box(44, 28, 56, 30, "#ead9c0");
  box(44, 37, 56, 39, "#a5805c");
  for (let x = 46; x <= 55; x += 3) {
    box(x, 27, x, 30, "#a5805c");
    box(x + 1, 31, x + 1, 35, "#a5805c");
    box(x + 2, 36, x + 2, 39, "#3a2a20");
  }
  disc(42);
  disc(58);
  // The end of the rope.
  box(46, 39, 49, 43, "#3a2a20");
  box(47, 39, 48, 43, "#ead9c0");
  box(38, 42, 48, 44, "#ead9c0");
  box(38, 44, 48, 44, "#a5805c");
  box(41, 42, 42, 44, "#d64a52");

  if (opponent === null) {
    // Lamp off: a low grey cap.
    box(16, 4, 24, 5, "#4a515d");
    box(18, 3, 22, 3, "#9aa2ad");
    // The screen: a rope across it and a marker at the middle.
    box(9, 12, 32, 29, "#3b7dd4");
    box(9, 22, 32, 22, "#ead9c0");
    box(9, 23, 32, 23, "#cdb995");
    box(20, 16, 21, 28, "#ffffff");
    box(22, 16, 25, 17, "#d64a52");
    box(22, 18, 23, 18, "#d64a52");
    box(19, 21, 22, 24, "#f2c14e");
  } else {
    // Lamp raised and lit.
    box(16, 5, 24, 5, "#4a515d");
    box(17, 1, 23, 4, "#f2c14e");
    box(18, 0 + 1, 22, 1, "#fff6d8");
    box(18, 2, 19, 3, "#fff6d8");
    box(13, 2, 14, 2, "#f2c14e");
    box(26, 2, 27, 2, "#f2c14e");
    box(9, 12, 32, 29, "#3b7dd4");
    FACES[opponent].forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (ch !== ".") box(13 + i, 14 + j, 13 + i, 14 + j, FACE_COLOURS[ch]);
      }),
    );
  }

  outline(img, OUTLINE);
  return img;
}

/** The free machine and the five busy ones, at 4x and 1x on a wood floor with tile lines. */
export function machinePreview() {
  const ids = [null, ...Object.keys(FACES)];
  const pad = 8;
  const sheet = create(pad + 3 * (256 + pad), 2 * (192 + 14 + pad) + 48 + 2 * pad);
  fillRect(sheet, 0, 0, sheet.w, sheet.h, PAPER);
  const floor = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    for (let t = 0; t <= 2; t++) fillRect(sheet, x + t * 32 * z, y + 16 * z, 1, 32 * z, "#d8c9ae");
    for (let t = 0; t <= 1; t++) fillRect(sheet, x, y + (16 + t * 32) * z, 64 * z, 1, "#d8c9ae");
  };
  ids.forEach((id, i) => {
    const img = drawMachine(id);
    const x = pad + (i % 3) * (256 + pad);
    const y = pad + Math.floor(i / 3) * (192 + 14 + pad);
    label(sheet, x, y, id ?? "free");
    floor(x, y + 14, 4);
    blit(sheet, scaleNearest(img, 4), x, y + 14);
    const sx = pad + i * 72;
    const sy = sheet.h - 48 - pad;
    floor(sx, sy, 1);
    blit(sheet, img, sx, sy);
  });
  return sheet;
}

// ---------------------------------------------------------------------------
// Opponents and sheet
// ---------------------------------------------------------------------------

/** One entry per opponent in ladder order; its poses in column order. @type {Record<string, Record<string, (f: Frame) => void>>} */
const DRAW = {
  cat: {
    "pull.0": (f) => catPull(f, 0),
    "pull.1": (f) => catPull(f, 1),
    win: catWin,
    lose: catLose,
    "warn.nap": catYawn,
    nap: catNap,
  },
  buffalo: {
    "pull.0": (f) => bufPull(f, 0),
    "pull.1": (f) => bufPull(f, 1),
    win: bufWin,
    lose: bufLose,
    "warn.yank": bufYank,
  },
  monkey: {
    "pull.0": (f) => monkeyPull(f, 0),
    "pull.1": (f) => monkeyPull(f, 1),
    win: monkeyWin,
    lose: monkeyLose,
    "warn.burst": monkeyBurst,
  },
  elephant: {
    "pull.0": (f) => elePull(f, 0),
    "pull.1": (f) => elePull(f, 1),
    win: eleWin,
    lose: eleLose,
    "warn.heavier": eleHeavier,
  },
  dragon: {
    "pull.0": (f) => dragonPull(f, 0),
    "pull.1": (f) => dragonPull(f, 1),
    win: dragonWin,
    lose: dragonLose,
    "warn.nap": dragonYawn,
    nap: dragonNap,
    "warn.yank": dragonYank,
    "warn.burst": dragonBurst,
  },
};

/** The poses of each opponent in column order; a row of the sheet. @type {Record<string, string[]>} */
export const POSES = Object.fromEntries(Object.entries(DRAW).map(([o, p]) => [o, Object.keys(p)]));

/** @param {string} opponent @param {string} pose @returns {Img} */
export function drawPose(opponent, pose) {
  const draw = DRAW[opponent]?.[pose];
  if (!draw) throw new Error(`tug: no pose ${opponent} ${pose}`);
  const f = frame();
  draw(f);
  outline(f.img, OUTLINE);
  return f.img;
}

/** The opponent sheet: one row per opponent, one column per pose; unused cells stay transparent. @returns {Img} */
export function buildSheet() {
  const rows = Object.entries(POSES);
  const sheet = create(SHEET_COLS * POSE_SIZE, rows.length * POSE_SIZE);
  rows.forEach(([opponent, poses], r) =>
    poses.forEach((pose, c) => blit(sheet, drawPose(opponent, pose), c * POSE_SIZE, r * POSE_SIZE)),
  );
  return sheet;
}

// ---------------------------------------------------------------------------
// Review images
// ---------------------------------------------------------------------------

const PAPER = "#eadfca";

/** A solid black copy of the painted pixels. @param {Img} img */
function silhouette(img) {
  const out = create(img.w, img.h);
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3]) out.data.set([0, 0, 0, 255], i);
  return out;
}

/** @param {Img} sheet @param {number} x @param {number} y @param {string} s */
function label(sheet, x, y, s) {
  const t = create(s.length * 4, 5);
  drawText(t, 0, 0, s, OUTLINE);
  blit(sheet, scaleNearest(t, 2), x, y);
}

/** Every pose of one opponent at 4x (four a row), then as silhouettes at 2x and at 1x. @param {string} opponent */
export function opponentPreview(opponent) {
  const poses = POSES[opponent];
  const pad = 8;
  const rows = Math.ceil(poses.length / 4);
  const w = pad + 4 * (256 + pad);
  const perRow = 8;
  const small = Math.ceil(poses.length / perRow);
  const sheet = create(w, rows * (256 + 18) + small * (128 + pad) + 64 + 3 * pad);
  fillRect(sheet, 0, 0, sheet.w, sheet.h, PAPER);
  const imgs = poses.map((p) => drawPose(opponent, p));
  imgs.forEach((img, i) => {
    const x = pad + (i % 4) * (256 + pad);
    const y = pad + Math.floor(i / 4) * (256 + 18);
    label(sheet, x, y, poses[i]);
    fillRect(sheet, x, y + 14, 256, 256, "#f4f6f8");
    fillRect(sheet, x, y + 14 + 62 * 4, 256, 1, "#e58a80");
    blit(sheet, scaleNearest(img, 4), x, y + 14);
  });
  let y = pad + rows * (256 + 18);
  imgs.forEach((img, i) =>
    blit(
      sheet,
      scaleNearest(silhouette(img), 2),
      pad + (i % perRow) * (128 + 4),
      y + Math.floor(i / perRow) * (128 + pad),
    ),
  );
  y += small * (128 + pad);
  imgs.forEach((img, i) => blit(sheet, img, pad + i * 72, y));
  return sheet;
}

/** All frames at 2x, one row per opponent. */
export function overviewPreview() {
  return scaleNearest(
    (() => {
      const s = buildSheet();
      const out = create(s.w, s.h);
      fillRect(out, 0, 0, out.w, out.h, PAPER);
      for (let r = 0; r < s.h / POSE_SIZE; r++)
        fillRect(out, 0, r * POSE_SIZE + 62, out.w, 1, "#e58a80");
      blit(out, s, 0, 0);
      return out;
    })(),
    2,
  );
}

function main() {
  const dir = resolve(ROOT, ".cache/sprites");
  mkdirSync(dir, { recursive: true });
  const write = (/** @type {string} */ name, /** @type {Img} */ img) => {
    writeFileSync(resolve(dir, name), encodePng(img));
    console.log(`tug: ${resolve(dir, name)}`);
  };
  for (const o of Object.keys(POSES)) write(`tug-${o}.png`, opponentPreview(o));
  write("tug-overview.png", overviewPreview());
  write("tug-machine.png", machinePreview());
  if (process.argv.includes("--export")) {
    for (const id of [null, ...Object.keys(POSES)]) {
      const key = id ? `machine.tug.on.${id}` : "machine.tug";
      writeFileSync(resolve(ROOT, `assets/art/export/${key}.png`), encodePng(drawMachine(id)));
      console.log(`tug: ${key}.png`);
    }
    writeFileSync(resolve(ROOT, "public/sprites/tug.png"), encodePng(buildSheet()));
    console.log("tug: public/sprites/tug.png");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
