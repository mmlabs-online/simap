// GAME-038, GAME-044, GAME-047, GAME-049: the 4 starter pets, the butterfly, snake and snowman, the Chibi boy and the Coat boy (VIS-08, D218, D223, D224, OQ-251/252/256), pixel grids in code, 16 x 16 px cells, the two boys 32 x 48 (sleep 32 x 16, D223 amendment; D138).
// GAME-050: the White snake (snake shape, white palette). GAME-052, GAME-054: the Chibi girl (D234), the Dress girl and the Suit boy (D235), same cells as the boys.
// GAME-055: the Dino, the Bell cat and the Bear kid, 32 x 32 cells; the Kung fu kid, the Detective kid and the Magician, 32 x 48 cells (D236).
// Run `pnpm sprites:pets` to write assets/art/export/pet.*.png and .cache/sprites/pets-preview.png, then
// `pnpm sprites:pack --keep-atlas`. Pets are never recoloured: every pixel is a style guide section 3 colour.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { drawText } from "./font.mjs";
import { encodePng } from "./png.mjs";
import { blit, create, fillRect, flipX, rgba, scaleNearest } from "./raster.mjs";

/** The lib PET_IDS in src/lib/sprites/wardrobe.ts equals this list (a test keeps them equal). */
export const PET_IDS = [
  "cat_orange",
  "cat_black",
  "shiba",
  "corgi",
  "butterfly",
  "snake",
  "snowman",
  "chibi_boy",
  "coat_boy",
  "snake_white",
  "chibi_girl",
  "dress_girl",
  "suit_boy",
  "dino",
  "bell_cat",
  "bear_kid",
  "kungfu_kid",
  "detective_kid",
  "magician",
];

const SIZE = 16;
/** Pets with a cell other than 16 x 16 (D223 amendment): the Chibi boy, the Coat boy (D224), the Chibi girl (D234), the Dress girl and the Suit boy (D235) are 32 x 48 standing humans, 32 x 16 asleep; the Dino, the Bell cat and the Bear kid (D236) are 32 x 32 critters, 32 x 16 asleep; the Kung fu kid, the Detective kid and the Magician (D236) are humans again. */
export const PET_CELLS = {
  chibi_boy: { walk: [32, 48], sit: [32, 48], sleep: [32, 16] },
  coat_boy: { walk: [32, 48], sit: [32, 48], sleep: [32, 16] },
  chibi_girl: { walk: [32, 48], sit: [32, 48], sleep: [32, 16] },
  dress_girl: { walk: [32, 48], sit: [32, 48], sleep: [32, 16] },
  suit_boy: { walk: [32, 48], sit: [32, 48], sleep: [32, 16] },
  dino: { walk: [32, 32], sit: [32, 32], sleep: [32, 16] },
  bell_cat: { walk: [32, 32], sit: [32, 32], sleep: [32, 16] },
  bear_kid: { walk: [32, 32], sit: [32, 32], sleep: [32, 16] },
  kungfu_kid: { walk: [32, 48], sit: [32, 48], sleep: [32, 16] },
  detective_kid: { walk: [32, 48], sit: [32, 48], sleep: [32, 16] },
  magician: { walk: [32, 48], sit: [32, 48], sleep: [32, 16] },
};
/** The [w, h] cell of an export key. @param {string} key */
export function cellOf(key) {
  const [, id, anim] = key.split(".");
  return PET_CELLS[id]?.[anim] ?? [SIZE, SIZE];
}
export const OUTLINE = "#2a3140";
/** The shared contact shadow of the pet layer: `#202a3a` at the alpha of the committed `avatar.shadow` (78). */
export const SHADOW_COLOUR = "#202a3a";
export const SHADOW_ALPHA = 78;

/**
 * Role letters shared by every pet: O outline, B body, S shade, L light (belly, cheeks, paws), E eye, N nose,
 * T inner ear. Only colours from the style guide section 3 table (Gingerbread, Gold, Wood, PC greys, Accent warm).
 */
export const PET_LEGENDS = {
  cat_orange: {
    O: OUTLINE,
    B: "#c98a4b",
    S: "#a86d36",
    L: "#f3e6d0",
    E: OUTLINE,
    N: "#e8b8a0",
    T: "#e8b8a0",
  },
  cat_black: {
    // Light rim (wall top) instead of the shared outline, so the dark body reads on dark backgrounds (Ming, D138).
    O: "#8b95a7",
    B: "#3a4250",
    S: "#262b33",
    L: "#4a515d",
    E: "#f2c14e",
    N: "#e8b8a0",
    T: "#e8b8a0",
  },
  shiba: {
    O: OUTLINE,
    B: "#d29a62",
    S: "#b98450",
    L: "#fbf7f0",
    E: OUTLINE,
    N: OUTLINE,
    T: "#e8b8a0",
  },
  corgi: {
    O: OUTLINE,
    B: "#c98a4b",
    S: "#a86d36",
    L: "#fbf7f0",
    E: OUTLINE,
    N: OUTLINE,
    T: "#e8b8a0",
  },
  // GAME-044 (D218): never recolourable, section 3 colours only. O outline, B wings, S wing shade, L spots, T body.
  butterfly: { O: OUTLINE, B: "#38bdf8", S: "#7d98e3", L: "#f2c14e", E: OUTLINE, T: "#a86d36" },
  // O outline, B back, S spot and shade, H highlight, L cream belly, E eye, N tongue, T blush.
  snake: {
    O: OUTLINE,
    B: "#4ea56b",
    S: "#337a4d",
    H: "#7cc893",
    L: "#f3e6d0",
    E: OUTLINE,
    N: "#d64a52",
    T: "#e8b8a0",
  },
  // O outline, B snow, S shade, E eye and buttons, N carrot, R scarf and hat band, H hat, J hat shade, A stick arms.
  snowman: {
    O: OUTLINE,
    B: "#fbf7f0",
    S: "#d2d8e0",
    E: OUTLINE,
    N: "#f59e0b",
    R: "#e86a5a",
    H: "#5a7bd6",
    J: "#4462b5",
    A: "#a86d36",
  },
  // GAME-047 (D223): O outline, R light rim of hair and trousers (reads on the dark map), H hair, J hair highlight,
  // K sleeves and trousers, L skin, P hands, T blush, E eye, Y iris, I eye highlight, M mouth, W jacket and shoes,
  // S jacket shade, U badge. Mouth `#e86a5a` is the Accent warm red of style guide section 3.
  chibi_boy: {
    O: OUTLINE,
    R: "#8b95a7",
    H: "#262b33",
    J: "#3a4250",
    K: "#3a4250",
    L: "#f3e6d0",
    P: "#f3e6d0",
    T: "#e8b8a0",
    E: "#3a2a20",
    Y: "#a86d36",
    I: "#fbf7f0",
    M: "#e86a5a",
    W: "#fbf7f0",
    S: "#d2d8e0",
    U: "#5a7bd6",
  },
  // GAME-049 (D224): O outline, R light rim (reads on the dark map), H hair, J hair highlight, L skin, P hands, T blush,
  // E eye lid and pupil, Y iris, V lower iris, I eye highlight, M smile, C coat, D coat shade, G hoodie, F hoodie shade,
  // zip and cuffs, S light shirt stripe, K trousers, Q cargo pocket flap, X shoes. All section 3 colours.
  coat_boy: {
    O: OUTLINE,
    R: "#8b95a7",
    H: "#262b33",
    J: "#3a4250",
    L: "#f3e6d0",
    P: "#f3e6d0",
    T: "#e8b8a0",
    E: "#262b33",
    Y: "#3b7dd4",
    V: "#6aa3ee",
    I: "#fbf7f0",
    M: "#a86d36",
    C: "#ead9c0",
    D: "#cdb995",
    G: "#4a515d",
    F: "#353b45",
    S: "#9aa2ad",
    K: "#262b33",
    Q: "#3a4250",
    X: "#3a4250",
  },
  // GAME-050: the Snake's letters with a white palette, never recoloured. Style guide section 3: O and E outline, B back
  // Floor seasonal (Gingerbread), S shade Keyboard keys, H highlight Desk top highlight, L belly Gingerbread cream,
  // N tongue Holly red, T blush Gingerbread peach.
  snake_white: {
    O: OUTLINE,
    B: "#e9ecef",
    S: "#c6ccd4",
    H: "#ffffff",
    L: "#f3e6d0",
    E: OUTLINE,
    N: "#d64a52",
    T: "#e8b8a0",
  },
  // GAME-052 (D234): O outline, R warm hair outline, H hair, J hair highlight, G hair strand, L skin, P hands, T blush,
  // Q neck and legs, E eye lid, Y iris, V lower iris, I eye highlight, U closed eye, M mouth, W blouse, stripes and socks,
  // S blouse shade, C sailor collar and cuffs, B skirt, D skirt pleat, K bow, hearts and star, N bow knot, A yellow
  // clips, F notebook cover, Z notebook spiral, X loafers. All section 3 colours.
  chibi_girl: {
    O: OUTLINE,
    R: "#3a2a20",
    H: "#c9a27a",
    J: "#ead9c0",
    G: "#a5805c",
    L: "#f3e6d0",
    P: "#f3e6d0",
    Q: "#f3e6d0",
    T: "#f6a5bd",
    E: "#3a2a20",
    U: "#3a2a20",
    Y: "#3b7dd4",
    V: "#6aa3ee",
    I: "#ffffff",
    M: "#e86a5a",
    W: "#fbf7f0",
    S: "#d2d8e0",
    C: "#6aa3ee",
    B: "#6aa3ee",
    D: "#3b7dd4",
    K: "#f6a5bd",
    N: "#d4577d",
    A: "#f2c14e",
    F: "#fff6d8",
    Z: "#8b95a7",
    X: "#a86d36",
  },
  // GAME-054 (D235): O outline, R light rim of the black hair (reads on the dark map), H hair, J hair highlight, L skin,
  // Q neck, arms and legs, P hands, T blush, E eye lid and pupil, Y iris, V lower iris, I eye highlight, U closed eye,
  // M smile, B dress, D dress fold and far sock, K frill and socks, N shoes. All section 3 colours.
  dress_girl: {
    O: OUTLINE,
    R: "#8b95a7",
    H: "#262b33",
    J: "#4a515d",
    L: "#f3e6d0",
    Q: "#f3e6d0",
    P: "#f3e6d0",
    T: "#e8b8a0",
    E: "#262b33",
    Y: "#3a2a20",
    V: "#a86d36",
    I: "#ffffff",
    U: "#3a2a20",
    M: "#a86d36",
    B: "#f6a5bd",
    D: "#d9837a",
    K: "#f4dbd1",
    N: "#d4577d",
  },
  // GAME-054 (D235): O outline, R light rim of hair, trousers and soles, H hair, J hair highlight, L skin, P hands,
  // T ear shade, E eyebrow, G sunglasses, V lens shade, I lens highlight, M smirk, W shirt and cuffs, K suit,
  // F lapel, seams and far leg, A tie, S button, X shoes. All section 3 colours.
  suit_boy: {
    O: OUTLINE,
    R: "#8b95a7",
    H: "#262b33",
    J: "#4a515d",
    L: "#f3e6d0",
    P: "#f3e6d0",
    T: "#e8b8a0",
    E: "#262b33",
    G: "#262b33",
    V: "#4a515d",
    I: "#ffffff",
    M: "#3a2a20",
    W: "#fbf7f0",
    K: "#3a4250",
    F: "#262b33",
    A: "#262b33",
    S: "#8b95a7",
    X: "#262b33",
  },
  // GAME-055 (D236), the three critters: O outline, B fur, skin or coat, S shade, H highlight, L belly or face, T blush
  // and inner ear, E eye, I eye highlight and teeth, U closed eye, N nose, M mouth, Z spikes, C collar, A bell, P soles.
  // All section 3 colours.
  dino: {
    O: OUTLINE,
    B: "#5ee08f",
    S: "#4ea56b",
    H: "#d3ebdf",
    L: "#fff3c4",
    T: "#e58a80",
    E: "#262b33",
    I: "#ffffff",
    U: "#262b33",
    M: "#e86a5a",
    Z: "#f2c14e",
  },
  bell_cat: {
    O: OUTLINE,
    B: "#fbf7f0",
    S: "#d2d8e0",
    L: "#ffffff",
    T: "#f6a5bd",
    E: "#236e6b",
    I: "#ffffff",
    U: "#3a4250",
    N: "#e86a5a",
    M: "#3a4250",
    C: "#2f8f8a",
    A: "#f2c14e",
    P: "#f6a5bd",
  },
  bear_kid: {
    O: OUTLINE,
    B: "#d29a62",
    S: "#b98450",
    H: "#ead9c0",
    L: "#fff6d8",
    T: "#f6a5bd",
    E: "#262b33",
    U: "#262b33",
    M: "#a86d36",
    P: "#ead9c0",
  },
  // GAME-055 (D236), the three humans: O outline, H hair, J highlight, L skin, P hands, T blush or freckles, E eye,
  // I eye and lens highlight, U closed eye, M mouth, X shoes, then the clothes. All section 3 colours.
  kungfu_kid: {
    O: OUTLINE,
    H: "#a86d36",
    J: "#d29a62",
    L: "#f4dbd1",
    P: "#f4dbd1",
    T: "#e58a80",
    E: "#262b33",
    I: "#ffffff",
    U: "#262b33",
    M: "#a8343c",
    B: "#d64a52",
    V: "#a8343c",
    W: "#fbf7f0",
    S: "#d2d8e0",
    D: "#2f8f8a",
    X: "#4a515d",
  },
  detective_kid: {
    O: OUTLINE,
    H: "#c4561a",
    L: "#f3e6d0",
    P: "#f3e6d0",
    T: "#c98a4b",
    E: "#337a4d",
    I: "#ffffff",
    U: "#3a2a20",
    M: "#a86d36",
    C: "#7cc893",
    D: "#337a4d",
    A: "#fff3c4",
    N: "#f2c14e",
    Z: "#f2c14e",
    V: "#bfe3f5",
    F: "#a5805c",
    X: "#a86d36",
  },
  magician: {
    O: OUTLINE,
    G: "#8b95a7",
    L: "#f4dbd1",
    T: "#e8b8a0",
    E: "#262b33",
    I: "#ffffff",
    U: "#262b33",
    M: "#a8343c",
    K: "#4462b5",
    J: "#7d98e3",
    C: "#b03060",
    D: "#f1dfae",
    S: "#f7c61c",
    W: "#fbf7f0",
    N: "#3e4f78",
    X: "#8b95a7",
  },
};

/** Which drawing a pet uses: the two cats share their geometry. */
const SHAPE = {
  cat_orange: "cat",
  cat_black: "cat",
  shiba: "shiba",
  corgi: "corgi",
  butterfly: "butterfly",
  snake: "snake",
  snowman: "snowman",
  chibi_boy: "chibi_boy",
  coat_boy: "coat_boy",
  snake_white: "snake",
  chibi_girl: "chibi_girl",
  dress_girl: "dress_girl",
  suit_boy: "suit_boy",
  dino: "critter",
  bell_cat: "critter",
  bear_kid: "critter",
  kungfu_kid: "kid",
  detective_kid: "kid",
  magician: "kid",
};

// Shared sit and sleep bodies (below each pet's own head rows). Rows are right-padded with "." to 16.
const SIT_BODY_S = [
  ".....OBLLBO",
  "....OBBLLBBO",
  "...OBBBLLBBBO",
  "...OBBBBBBBBO",
  "...OBLOBBOLBO",
  "...OOOOOOOOOO",
];
const SIT_BODY_N = [
  ".....OBBBBO",
  "....OBBBBBBO",
  "...OBBBBBBBBO",
  "...OBBBSSBBBO",
  "...OBBBSSBBBO",
  "...OOOOOOOOOO",
];
const SIT_BODY_E = [
  ".......OBBBBBLLO",
  "......OBBBBBBLLO",
  "....OOBBBBBBBLLO",
  "...OBBBBBBBBBBLO",
  "..OBBBBBBBBBBBBO",
  "OSOBBBBBBBBBOLLO",
  "..OOOOOOOOOOOOO",
];
const SLEEP_BODY = [
  "...OOOOOOOOOOOOO",
  "..OBBBBBBBBBBBBO",
  ".OBBBBBBBBBBEEBO",
  ".OBBBBBBBBLLLLNO",
  "..OOOOOOOOOOOOO",
];

/**
 * Per shape and view: `top` (rows above the legs, from the first ear row down), the leg `stamp` and the leg x
 * positions. Walk frame 0 is the standing frame.
 */
const SHAPES = {
  cat: {
    e: {
      top: [
        "........OO...OO",
        "OO......OTOOOTO",
        "OBO.....OBBBBBBO",
        "OBOOOOOOOBBBBEBO",
        "OBBBBBBBBBBBLLNO",
        ".OOBBBBBBBBBBBBO",
        "..OBBBBBLLLBBBO",
        "..OOOOOOOOOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [3, 9],
    },
    s: {
      top: [
        "....OO....OO",
        "....OTOOOOTO",
        "....OBBBBBBO",
        "....OBEBBEBO",
        "....OBLNNLBO",
        "....OBBBBBBO",
        ".....OBLLBO",
        ".....OBLLBO",
        ".....OOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [5, 8],
    },
    n: {
      top: [
        "....OO....OO",
        "....OBOOOOBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        ".....OBSSBO",
        ".....OBSSBO",
        ".....OOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [5, 8],
    },
    headE: [
      "........OO...OO",
      "........OTOOOTO",
      "........OBBBBBBO",
      "........OBBBBEBO",
      "........OBBBLLNO",
    ],
    earsSleep: "..........OO.OO",
  },
  shiba: {
    e: {
      top: [
        ".........O...O",
        "..OOO...OTO.OTO",
        ".OBBBO..OBBBBBBO",
        ".OBLBO..OBBBBEBO",
        ".OBBBOOOOBBBLLNO",
        ".OOBBBBBBBBBLLLO",
        "..OBBBBBBBBBBBO",
        "..OBBBBBBBLLLLO",
        "..OOOOOOOOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [3, 10],
    },
    s: {
      top: [
        ".....O....O",
        "....OTOOOOTO",
        "....OBBBBBBO",
        "....OBEBBEBO",
        "....OLLNNLLO",
        "....OBLLLLBO",
        ".....OBLLBO",
        ".....OBLLBO",
        ".....OOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [5, 8],
    },
    n: {
      top: [
        ".....O....O",
        "....OBOOOOBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        ".....OBLLBO",
        ".....OBLLBO",
        ".....OOOOOO",
      ],
      stamp: ["OBO", "OBO", "OLO"],
      xs: [5, 8],
    },
    headE: [
      ".........O...O",
      "........OTO.OTO",
      "........OBBBBBBO",
      "........OBBBBEBO",
      "........OBBLLLNO",
    ],
    earsSleep: "..........O...O",
  },
  corgi: {
    e: {
      top: [
        "........OO...OO",
        ".......OTTO.OTTO",
        "........OBBBBBBO",
        "........OBBLBEBO",
        "........OBLLLLNO",
        ".OOOOOOOOBBLLLLO",
        "OBBBBBBBBBBBBLLO",
        "OBBSSBBBBBBBLLLO",
        ".OBBBBBBBBBBLLO",
        ".OOOOOOOOOOOOO",
      ],
      stamp: ["OBO", "OLO"],
      xs: [2, 9],
    },
    s: {
      top: [
        "...OO......OO",
        "..OTTOOOOOOTTO",
        "...OTBBBBBBTO",
        "....OBEBBEBO",
        "....OBLNNLBO",
        "....OBLLLLBO",
        "....OBLLLLBO",
        "...OBBBLLBBBO",
        "...OBBBBBBBBO",
        "...OOOOOOOOOO",
      ],
      stamp: ["OBO", "OLO"],
      xs: [4, 9],
    },
    n: {
      top: [
        "...OO......OO",
        "..OTTOOOOOOTTO",
        "...OTBBBBBBTO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "....OBBBBBBO",
        "...OBBBBBBBBO",
        "...OBBBSSBBBO",
        "...OBBBBBBBBO",
        "...OOOOOOOOOO",
      ],
      stamp: ["OBO", "OBO"],
      xs: [4, 9],
    },
    headE: [
      "........OO...OO",
      ".......OTTO.OTTO",
      "........OBBBBBBO",
      "........OBBLBEBO",
      "........OBLLLLNO",
    ],
    earsSleep: "........OOO..OOO",
  },
};

/** @param {string} row */
const pad = (row) => row.padEnd(SIZE, ".");

/** Rows (any count up to 16) bottom-aligned into a 16-row grid. @param {string[]} rows */
function bottomAlign(rows) {
  return [...Array(SIZE - rows.length).fill("."), ...rows].map(pad);
}

/**
 * The leg rows of one walk frame: two legs at `xs` (`dx` shifts, a lifted leg is one row shorter and capped).
 * @param {{ stamp: string[], xs: number[] }} view @param {[number, number][]} legs [dx, lift] for the two legs
 */
function legRows(view, legs) {
  const n = view.stamp.length;
  const rows = Array.from({ length: n }, () => Array(SIZE).fill("."));
  view.xs.forEach((x0, i) => {
    const [dx, lift] = legs[i];
    const stamp = lift ? [...view.stamp.slice(0, n - 1 - lift), "OOO"] : view.stamp;
    stamp.forEach((s, y) => {
      [...s].forEach((ch, k) => {
        rows[y][x0 + dx + k] = ch;
      });
    });
  });
  return rows.map((r) => r.join(""));
}

// Per frame, per leg: [dx, lift]. Frame 0 stands; 1 and 3 swing the legs; 2 stands with one leg raised.
const GAIT_E = [
  [
    [0, 0],
    [0, 0],
  ],
  [
    [-1, 0],
    [1, 0],
  ],
  [
    [0, 0],
    [0, 1],
  ],
  [
    [1, 0],
    [-1, 0],
  ],
];
const GAIT_FRONT = [
  [
    [0, 0],
    [0, 0],
  ],
  [
    [0, 1],
    [0, 0],
  ],
  [
    [0, 0],
    [0, 0],
  ],
  [
    [0, 0],
    [0, 1],
  ],
];

// ---- GAME-044 (D218): Butterfly, Snake and Snowman. Own full-frame grids, no legs, no SHAPES, no bottomAlign. ----

/** Rows (any count) ending on row `y1` of a 16-row grid. @param {string[]} rows @param {number} y1 */
function at(rows, y1) {
  const top = y1 + 1 - rows.length;
  return [...Array(top).fill("."), ...rows, ...Array(SIZE - 1 - y1).fill(".")].map(pad);
}

/** The back view: the face letters are plain wings or snow. @param {string[]} rows @param {Record<string, string>} map */
const back = (rows, map) => rows.map((r) => [...r].map((c) => map[c] ?? c).join(""));

// Butterfly: wings open, half, closed, half; the body bobs 1 px, always lifted 2-3 px over its shadow.
const BF_S = {
  open: [
    "......O..O......",
    ".OOOO..TT..OOOO.",
    "OBBBBO.TT.OBBBBO",
    "OBLLBBOTTOBBLLBO",
    "OBLLBSOTTOSBLLBO",
    ".OBBSBOTTOBSBBO.",
    "..OSSO.TT.OSSO..",
    "...OO..TT..OO...",
  ],
  half: [
    "......O..O......",
    "...OO..TT..OO...",
    "..OBBO.TT.OBBO..",
    "..OBLBOTTOBLBO..",
    "..OBSBOTTOBSBO..",
    "...OSO.TT.OSO...",
    "....O..TT..O....",
  ],
  closed: [
    "......O..O......",
    ".......TT.......",
    "......OBBO......",
    ".....OBLLBO.....",
    ".....OBSSBO.....",
    "......OSSO......",
    ".......OO.......",
  ],
};
const BF_E = {
  open: [
    "..........O.O...",
    ".........TTE....",
    "...OOOO..TT.....",
    "..OBBBBOOTT.....",
    ".OBLLBBSOTT.....",
    ".OBLLBSSOT......",
    "..OBBSSO.T......",
    "...OOOO.........",
  ],
  half: [
    "..........O.O...",
    ".........TTE....",
    ".....OOO.TT.....",
    "....OBBBOTT.....",
    "....OBLBOTT.....",
    "....OBSBOT......",
    ".....OSO.T......",
    "......O.........",
  ],
  closed: [
    "..........O.O...",
    ".........TTE....",
    ".......OOT......",
    "......OBBTT.....",
    "......OLBTT.....",
    "......OSBT......",
    ".......OST......",
    "........O.......",
  ],
};
const BF_SIT = {
  s: [...BF_S.closed, "......O..O......"],
  e: BF_E.closed,
  n: [...back(BF_S.closed, { L: "S", T: "B" }), "......O..O......"],
};
const BF_SLEEP = [
  "....OOOOO.......",
  "..OOBBBBBOO.O.O.",
  ".OBBLLBSSBOTTE..",
  "..OOSSSSSOOTT...",
  "....OOOOO..O....",
];
// walk frame -> [shape, lowest row]: 12 or 13, the shadow stays on rows 13-15.
const BF_GAIT = [
  ["open", 12],
  ["half", 13],
  ["closed", 12],
  ["half", 13],
];

// Snake head blocks (side view cols 8-15) and the front view; the body of the side view is a drawn ribbon.
const SN_HEAD_E = [".OOOO...", "OBHHBO..", "OBBEBO..", "OBTBBO..", "BBBBBONN", "OOOOOO.."];
const SN_HEAD_S = [
  "......OOOO......",
  ".....OBHHBO.....",
  "....OBBHHBBO....",
  "....OEBBBBEO....",
  "....OBTNNTBO....",
  ".....OBBBBO.....",
];
// Front/back body under the head, per walk frame: the tail curves right, centre, left, centre.
const SN_TAIL_S = [
  [".....OBLLBO.....", "......OBLLBO....", ".......OOOOO...."],
  [".....OBLLBO.....", ".....OBLLBO.....", "......OOOO......"],
  [".....OBLLBO.....", "....OBLLBO......", ".....OOOOO......"],
  [".....OBLLBO.....", ".....OBLLBO.....", ".....OOOOOO....."],
];

/** The side-view body ribbon (cols 0-7, rows 0-6), `phase` shifts the wave. @param {number} phase */
function snakeBodyE(phase) {
  const g = Array.from({ length: 8 }, () => Array(8).fill("."));
  for (let x = 0; x < 8; x++) {
    const cy = 4 + Math.round(Math.sin(x * 0.95 + phase));
    const t = x < 2 ? 0 : 1;
    for (let y = cy - t - 1; y <= cy + t + 1; y++) {
      const edge = y === cy - t - 1 || y === cy + t + 1;
      g[y][x] = edge ? "O" : y === cy + t ? "L" : x % 3 === 1 && y === cy ? "S" : "B";
    }
  }
  return g.map((r) => r.join(""));
}
const SN_PHASE = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];
/** @param {number} frame */
function snakeWalkE(frame) {
  const body = snakeBodyE(SN_PHASE[frame]);
  const rows = body.map((r, y) => r + (SN_HEAD_E[y] ?? "........"));
  // A neck: the head's left outline opens where the body meets it.
  return rows.map((r, y) =>
    y >= 2 && y <= 5 && r[7] !== "." && r[8] === "O" ? r.slice(0, 8) + "B" + r.slice(9) : r,
  );
}
const SN_SIT_BODY = [
  "....OBBBBBBO....",
  "..OOBSLLLLSBOO..",
  ".OBBBLLLLLLBBBO.",
  ".OOOOOOOOOOOOOO.",
];
const SN_SIT_E = [
  "........OOOO....",
  ".......OBHHBO...",
  ".......OBBEBO...",
  ".......OBTBBONN.",
  "......OOBBBBOO..",
  "....OOBSBBBBBO..",
  "..OOBBLLLLBSBBO.",
  ".OBBLLLLLLLLBBO.",
  ".OOOOOOOOOOOOOO.",
];
const SN_SLEEP = [
  "......OOOO......",
  ".....OBHHBO.....",
  ".....OBEEBTO....",
  ".OOOOOBBBBBOOO..",
  "OBSBLLLLLLLBSBO.",
  ".OOOOOOOOOOOOOO.",
];

// Snowman, 13 rows standing. Squash drops a row and widens the base; stretch adds a body row (at most 14 tall).
const SM_S = [
  ".....OOOOOO.....",
  ".....OHHHHO.....",
  "...OOORRRROOO...",
  "....OBBBBBBO....",
  "....OBEBBEBO....",
  "....OBBNNBBO....",
  "...ORRRRRRRRO...",
  "...OBBBBBBBSO...",
  ".A.OBBBEEBBBO.A.",
  "..AOBBBBBBBSOA..",
  "..OBBBBEEBBBBSO.",
  "..OBBBBBBBBBBSO.",
  "...OOOOOOOOOO...",
];
const SM_E = [
  "......OOOOOO....",
  "......OHHHHO....",
  "....OOORRRROOO..",
  "....OBBBBBBO....",
  "....OBBBBEBO....",
  "....OBBBBBBNNN..",
  "..RRRRRRRRRRO...",
  "..RRBBBBBBBBO...",
  "...OBBBEEBBBO.A.",
  "...OBBBBBBBSOA..",
  "..OBBBBEEBBBBO..",
  "..OBBBBBBBBBSO..",
  "...OOOOOOOOOO...",
];
/** @param {string[]} rows */
const SM_STRETCH = (rows) => [...rows.slice(0, 8), rows[7], ...rows.slice(8)];
/** One pixel wider on each side. @param {string} x */
function widen(x) {
  const c = [...x];
  const a = x.search(/[^.]/);
  const b = x.length - 1 - [...x].reverse().findIndex((ch) => ch !== ".");
  c[a - 1] = x[a];
  c[a] = x[a + 1];
  c[b + 1] = x[b];
  c[b] = x[b - 1];
  return c.join("");
}
/** One row shorter (the arm row) and a wider base. @param {string[]} rows */
const SM_SQUASH = (rows) =>
  rows.filter((_, i) => i !== 9).map((x, i, a) => (i >= a.length - 3 ? widen(x) : x));
const SM_SIT_S = [
  ...SM_S.slice(0, 8),
  "..AOBBBEEBBBOA..",
  "..AOBBBBBBBBOA..",
  "..OBBBBEEBBBBSO.",
  "...OOOOOOOOOO...",
];
const SM_SLEEP = [
  "....OOOOOO......",
  "....OHHHHO......",
  "..OOORRRROOOO...",
  "..OBBBBBBBBBO...",
  "..OBEEBBEEBNNN..",
  ".ORRRRRRRRRRO...",
  ".OBBBBBBBBBBBO..",
  "AOBBBBBEEBBBSO..",
  ".OBBBBBBBBBBBSO.",
  "..OOOOOOOOOOOO..",
];

// ---- GAME-047 (D223 amendment, Ming 2026-12-17): Chibi boy. A standing human in a 32 x 48 cell (sleep 32 x 16), about 38 px
// tall, drawn in the chibi style of the concept picture: head about half the height, big eyes with highlights, blush,
// open mouth, messy hair with a cowlick, short limbs. Every pixel is outlined (O, or the light rim R on hair and
// trousers); `sit` = standing and waving both hands. ----

/** Rows (any count) ending on row `y1` of a `w` x `h` cell. @param {string[]} rows @param {number} y1 @param {number} w @param {number} h */
function atCell(rows, y1, w, h) {
  const top = y1 + 1 - rows.length;
  return [...Array(top).fill("."), ...rows, ...Array(h - 1 - y1).fill(".")].map((r) =>
    r.padEnd(w, "."),
  );
}

/** Rows of a part, mirrored left to right. @param {string[]} rows */
const mirror = (rows) => rows.map((r) => [...r].reverse().join(""));

/** Stamps `rows` onto the character canvas at (x, y); "." is transparent. @param {string[][]} cv @param {string[]} rows @param {number} x @param {number} y */
function stamp(cv, rows, x, y) {
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch !== "." && cv[y + j]?.[x + i] !== undefined) cv[y + j][x + i] = ch;
    }),
  );
}

// Head, 20 x 20. R hair rim, H hair, J hair highlight, L skin, T blush, E eye, Y iris, I eye highlight, M mouth.
const CB_HEAD_S = [
  "........RR..........",
  ".......RHHR.........",
  "......RRRHHRRR......",
  "....RRHHJJHHHHRR....",
  "..RRHJHHHHHHHHJHRR..",
  ".RHHHHHHJJHHHHHHHHR.",
  "RHHHHHHHHHHHJHHHHHHR",
  "RHJHHHHHHHHHHHHHHJHR",
  "RHHHHHHHHHHHHHHHHHHR",
  "RHHHHHHHJHHHHHHHHHHR",
  "RHLEEELLHHHHLLEEELHR",
  "RHEIIEELLHHLLEIIEEHR",
  "RLEIEEELLLLLLEIEEELR",
  "RLEEYYELLLLLLEEYYELR",
  "RLEYYYELLLLLLEYYYELR",
  "RLLEEELLLLLLLLEEELLR",
  "RLLTTTLLOOOOLLTTTLLR",
  "OOLTTTLLOMMOLLTTTLOO",
  "..OOLLLLLOOLLLLLOO..",
  "....OOOOOOOOOOOO....",
];

// Back of the head: all hair.
const CB_HEAD_N = [
  ...CB_HEAD_S.slice(0, 10),
  ...Array.from(
    { length: 7 },
    (_, i) => "R" + (i === 2 ? "HHHHJHHHHHHHHHHHHH" : "H".repeat(18)) + "R",
  ),
  ".R" + "H".repeat(16) + "R.",
  "..R" + "H".repeat(14) + "R..",
  "...R" + "R".repeat(12) + "R...",
];

// Side view, facing right: hair at the back, one big eye, blush, a small open mouth at the face edge.
const CB_HEAD_E = [
  ...CB_HEAD_S.slice(0, 8),
  "R" + "H".repeat(17) + "R.",
  "R" + "H".repeat(16) + "R..",
  "R" + "H".repeat(8) + "LEEEL" + "LLL" + "O..",
  "R" + "H".repeat(8) + "EIIEE" + "LLL" + "O..",
  "R" + "H".repeat(8) + "EIEEE" + "LLL" + "O..",
  "R" + "H".repeat(8) + "EEYYE" + "LLL" + "O..",
  "R" + "H".repeat(8) + "EYYYE" + "LLL" + "O..",
  "R" + "H".repeat(8) + "LEEEL" + "LLL" + "O..",
  ".R" + "H".repeat(6) + "LLTTTLLLL" + "O..",
  ".." + "R".repeat(6) + "LLLLLLLOM" + "O..",
  ".......O" + "L".repeat(8) + "O...",
  "........" + "O".repeat(8) + "....",
];

// Torso, 10 x 10: white jacket, round blue badge on the left chest, front zip, pocket flaps, hem. Arms are stamped on top.
const CB_TORSO_S = [
  "OSSWWWWSSO",
  "OWWWWSWWWO",
  "OWWUWSWWWO",
  "OWUUUSWWWO",
  "OWWUWSWWWO",
  "OWWWWSWWWO",
  "OWSSWSWSSO",
  "OWWWWSWWWO",
  "OSSSSSSSSO",
  "OOOOOOOOOO",
];
const CB_TORSO_N = [
  "OSSSSSSSSO",
  ...Array.from({ length: 7 }, () => "OWWWWWWWWO"),
  "OSSSSSSSSO",
  "OOOOOOOOOO",
];
const CB_TORSO_E = [
  "OOOOOOOO",
  "OWWWWWSO",
  "OWWWWWSO",
  "OWWWWWSO",
  "OWWWWWSO",
  "OWWWWWSO",
  "OWSSSWSO",
  "OWWWWWSO",
  "OSSSSSSO",
  "OOOOOOOO",
];

// Arms hanging at the side (3 wide, left arm; the right arm is its mirror): black sleeve, hand, outline.
const CB_ARM = [".OO", "OKK", "OKK", "OKK", "OKK", "OKK", "OPP", "OPP", "OOO"];
const CB_ARM_E = ["OKKO", "OKKO", "OKKO", "OKKO", "OKKO", "OPPO", "OPPO", "OOOO"];
// A raised arm (9 wide, left side): open hand beside the head, sleeve running down to the shoulder.
const CB_WAVE = [
  "..OOO....",
  ".OPPPO...",
  "OPPPPO...",
  "OPPPPO...",
  ".OPPPO...",
  "..OKKO...",
  "..OKKKO..",
  "...OKKKO.",
  "....OKKKO",
  "....OKKKO",
  "....OOOOO",
];

// Legs, 5 wide per leg: trouser rows (rim R outside, K, O inside), then a white shoe and its outline.
const legUnit = (n, left) => {
  const row = left ? "RKKKO" : "OKKKR";
  return [...Array(n).fill(row), "OWWWO", "OOOOO"];
};
const legUnitE = (n, back) => {
  const row = back ? "RHHHO" : "RKKKO";
  return [...Array(n).fill(row), "OWWWO", "OOOOO"];
};
// e view legs per walk frame: [back x, front x, back lifted, front lifted] on the 32-wide cell.
const CB_E_LEGS = [
  [13, 14, 0, 0],
  [12, 16, 1, 0],
  [14, 14, 0, 0],
  [16, 12, 0, 1],
];
// s/n view: [left lifted, right lifted] and the arm swing [left dy, right dy].
const CB_S_LEGS = [
  [0, 0],
  [1, 0],
  [0, 0],
  [0, 1],
];
const CB_S_SWING = [
  [0, 0],
  [1, -1],
  [0, 0],
  [-1, 1],
];

/** The 48 rows of a standing, walking or waving Chibi boy. @param {string} anim @param {string} dir @param {number} frame */
function chibiStand(anim, dir, frame) {
  const cv = Array.from({ length: 48 }, () => Array(32).fill("."));
  const bob = anim === "walk" && frame === 2 ? 1 : 0;
  const top = 10 + bob;
  const ty = top + 20;
  const nl = 5 - bob;
  const walk = anim === "walk";
  const f = walk ? frame : 0;
  if (dir === "e") {
    stamp(cv, ["RRKKKKRR"], 12, ty + 10);
    const [bx, fx, bl, fl] = CB_E_LEGS[f];
    stamp(cv, legUnitE(nl - bl, true), bx, ty + 11);
    stamp(cv, legUnitE(nl - fl, false), fx, ty + 11);
    stamp(cv, CB_TORSO_E, 12, ty);
    if (walk) stamp(cv, CB_ARM_E, 14 + [0, 2, 0, -2][f], ty + 1);
    stamp(cv, CB_HEAD_E, 6, top);
  } else {
    stamp(cv, ["RKKKKKKKKR"], 11, ty + 10);
    const [ll, rl] = CB_S_LEGS[f];
    stamp(cv, legUnit(nl - ll, true), 11, ty + 11);
    stamp(cv, legUnit(nl - rl, false), 16, ty + 11);
    stamp(cv, dir === "s" ? CB_TORSO_S : CB_TORSO_N, 11, ty);
    if (walk) {
      const [dl, dr] = CB_S_SWING[f];
      stamp(cv, CB_ARM, 8, ty + 1 + dl);
      stamp(cv, mirror(CB_ARM), 21, ty + 1 + dr);
    }
    stamp(cv, dir === "s" ? CB_HEAD_S : CB_HEAD_N, 6, top);
  }
  if (anim === "sit") {
    stamp(cv, CB_WAVE, 3, ty - 7);
    stamp(cv, mirror(CB_WAVE), 20, ty - 7);
  }
  return cv.map((r) => r.join(""));
}

// Sleep, 26 x 13 in the 32 x 16 cell: lying on his side, legs to the left, head on the right, closed eyes.
const CB_SLEEP_HEAD = [
  "...RRRRRRRR...",
  ".RRHHHHJHHHRR.",
  "RHHHJHHHHHHHHR",
  "RHHHHHHHHHJHHR",
  "RHHHHHHHHHHHHR",
  "RHHHHHHHHHHHHR",
  "RHHLLLLLLLLHHR",
  "RLOOOLLLLOOOLR",
  "RLTTLLLLLLTTLR",
  "RRLLLLLLLLLLRR",
  ".OLLLOMMOLLLO.",
  "..OLLLLLLLLO..",
  "...OOOOOOOO...",
];
const CB_SLEEP_BODY = [
  ".......OOOOOOOO",
  ".......OSSWWWWW",
  "..RRRRRROWWWWWW",
  ".RKKKKKKOWWWWWW",
  "OWKKKKKKOWWUWWW",
  "OWKKKKKKOWUUUWW",
  "OWKKKKKKOWWUWWW",
  ".OOOOOOOOWWWWWW",
  ".......OOOOOOOO",
];
function chibiSleep() {
  const cv = Array.from({ length: 13 }, () => Array(32).fill("."));
  stamp(cv, CB_SLEEP_BODY, 3, 4);
  stamp(cv, CB_SLEEP_HEAD, 15, 0);
  return cv.map((r) => r.join(""));
}

/** The rows of a Chibi boy frame. @param {string} anim @param {string} dir @param {number} frame */
function chibiRows(anim, dir, frame) {
  if (anim === "sleep") return atCell(chibiSleep(), 15, 32, 16);
  return chibiStand(anim, dir, frame);
}

// ---- GAME-049 (D224): Coat boy. A second standing chibi human in the same 32 x 48 cell (sleep 32 x 16): messy black
// hair with a parted fringe, big blue eyes with highlights, blush, a closed smile, a long beige coat over a dark grey
// hoodie and a striped shirt, black cargo trousers, dark shoes. Original art after the concept picture, not traced.
// Every pixel is outlined (O, or the light rim R on hair, trousers and soles). `sit` = standing as in the picture:
// one hand holds the coat at the chest, the other is in the trouser pocket. ----

// Head, 20 x 20. R hair rim, H hair, J hair highlight, L skin, T blush, E lid and pupil, Y iris, V lower iris, I eye
// highlight, M smile. Skin L only in the head.
const CO_HEAD_S = [
  ".....R.....RR.......",
  "....RHR...RHHR..R...",
  "..R.RHHRRRRHHHRRHR..",
  "..RRHHHHJHHHHHHHHHR.",
  ".RRHHHHHHHHHHJHHHHRR",
  "RHHHJHHHHHHHHHHHHHHR",
  "RHHHHHHHHHHHHHHHJHHR",
  "RHHHHHHHHLLHHHHHHHHR",
  "RHHHHHHHLLLLHHHHHHHR",
  "RHHLLLLLLHHLLLLLLHHR",
  "RHEEEEEELHHLEEEEEEHR",
  "RHYIIYYYLLHLYIIYYYHR",
  "RHYIEEYYLLLLYIEEYYHR",
  "RHYYEEYYLLLLYYEEYYHR",
  "RLYYEEYYLLLLYYEEYYLR",
  "RLVVVVVVLLLLVVVVVVLR",
  "RLLTTTLLLLLLLLTTTLLR",
  "OOLTTTLLMLLMLLTTTLOO",
  "..OOLLLLLMMLLLLLOO..",
  "....OOOOOOOOOOOO....",
];
// Back of the head: all hair.
const CO_HEAD_N = [
  ...CO_HEAD_S.slice(0, 7),
  ...Array.from(
    { length: 10 },
    (_, i) => "R" + (i === 3 ? "HHHHJHHHHHHHHHHHHH" : "H".repeat(18)) + "R",
  ),
  ".R" + "H".repeat(16) + "R.",
  "..R" + "H".repeat(14) + "R..",
  "...R" + "R".repeat(12) + "R...",
];
// Side view, facing right: hair at the back, one big eye, blush, a small smile at the face edge.
const CO_HEAD_E = [
  ...CO_HEAD_S.slice(0, 7),
  "R" + "H".repeat(17) + "R.",
  "R" + "H".repeat(16) + "R..",
  "R" + "H".repeat(14) + "LL" + "O..",
  "R" + "H".repeat(8) + "EEEEE" + "LLL" + "O..",
  "R" + "H".repeat(8) + "YIIYY" + "LLL" + "O..",
  "R" + "H".repeat(8) + "YIEEY" + "LLL" + "O..",
  "R" + "H".repeat(8) + "YYEEY" + "LLL" + "O..",
  "R" + "H".repeat(8) + "YYEEY" + "LLL" + "O..",
  "R" + "H".repeat(8) + "VVVVV" + "LLL" + "O..",
  ".R" + "H".repeat(6) + "LLTTTLLLL" + "O..",
  ".." + "R".repeat(6) + "LLLLLLLMM" + "O..",
  ".......O" + "L".repeat(8) + "O...",
  "........" + "O".repeat(8) + "....",
];

// Torso with the coat, 12 x 13 (x 10..21): beige coat, hoodie and striped shirt between the lapels, zip, ribbed hem,
// black trousers at the waist, two coat tails that end below the hoodie.
const CO_TORSO_S = [
  "OCCGGGGGGCCO",
  "OCDGSSSSGDCO",
  "OCDGFFFFGDCO",
  "OCDGSSSSGDCO",
  "OCDGGFGGGDCO",
  "OCDGGFGGGDCO",
  "OCCGGFGGGCCO",
  "OCCGGFGGGCCO",
  "OCCFFFFFFCCO",
  "OCCOKKKKOCCO",
  "OCCO....OCCO",
  "OCDO....ODCO",
  "OOOO....OOOO",
];
const CO_TORSO_N = [
  "OCCGGGGGGCCO",
  "OCCCGGGGCCCO",
  "OCCCCCCCCCCO",
  ...Array.from({ length: 8 }, () => "OCCCCCDCCCCO"),
  "ODDDDDDDDDDO",
  "OOOOOOOOOOOO",
];
// Side torso, 10 x 13 (x 11..20): hood bunched at the back, coat, hoodie and stripes at the front, coat skirt.
const CO_TORSO_E = [
  "OOOCCCCSSO",
  "OGGCCCCFFO",
  "OCCCCCCSSO",
  "OCCCCCCGGO",
  "OCCCCCCGFO",
  "OCCCCCCGFO",
  "OCCCCCCGFO",
  "ODCCCCCGFO",
  "ODDDDDDFFO",
  "OCCCCCCCCO",
  "OCCCCCCCCO",
  "OCCCCCCDDO",
  "OOOOOOOOOO",
];

// Hanging coat sleeves (3 wide, left arm; the right arm is its mirror): cuff, hand, outline.
const CO_ARM = [".OO", "OCD", "OCD", "OCD", "OCD", "OFF", "OPP", "OPP", "OOO"];
const CO_ARM_E = ["OCCO", "OCCO", "OCCO", "OCCO", "OFFO", "OPPO", "OPPO", "OOOO"];
// The arm in the trouser pocket: the cuff ends at the hip, no hand shows.
const CO_ARM_POCKET = [".OO", "OCD", "OCD", "OCD", "OCD", "OCD", "OFF", "OOO"];
// The bent arm: fist holding the coat at the chest (x 11-13), forearm below it, elbow out to the side.
const CO_BENT = [
  "..OOO.....",
  ".OCCCOOOOO",
  "OCCCDOPPPO",
  "OCCCDOPPPO",
  "OCCCDOTTTO",
  "OCCCCOFFFO",
  "OCCCCCCCCO",
  ".OCCCCCCO.",
  "..OOOOOO..",
];
// The same arm seen from behind: only the elbow sticks out (left side form, mirrored for the right).
const CO_ELBOW = ["..OOO", "..OCC", "..OCD", ".OCCD", "OCCCD", "OCCCD", "OCCCD", ".OCCD", "..OOO"];

// Legs, 5 wide per leg: black trousers (light rim R outside, cargo pocket flap Q on his left leg), a dark shoe and
// its light sole rim.
const coLeg = (n, left) => {
  const rows = Array.from({ length: n }, (_, i) =>
    left ? "RKKKO" : i === 2 || i === 3 ? "OKQQR" : "OKKKR",
  );
  return [...rows, "OXXXO", "ORRRO"];
};
const coLegE = (n, back) => {
  const rows = Array.from({ length: n }, (_, i) =>
    back ? "RKKKO" : i === 2 || i === 3 ? "OKQKO" : "OKKKO",
  );
  return [...rows, "OXXXO", "ORRRO"];
};

/** The 48 rows of a standing, walking or resting Coat boy. @param {string} anim @param {string} dir @param {number} frame */
function coatStand(anim, dir, frame) {
  const cv = Array.from({ length: 48 }, () => Array(32).fill("."));
  const bob = anim === "walk" && frame === 2 ? 1 : 0;
  const top = 10 + bob;
  const ty = top + 20;
  const nl = 5 - bob;
  const walk = anim === "walk";
  const sit = anim === "sit";
  const f = walk ? frame : 0;
  if (dir === "e") {
    stamp(cv, ["RRKKKKRR"], 12, ty + 10);
    const [bx, fx, bl, fl] = CB_E_LEGS[f];
    stamp(cv, coLegE(nl - bl, true), bx, ty + 11);
    stamp(cv, coLegE(nl - fl, false), fx, ty + 11);
    stamp(cv, CO_TORSO_E, 11, ty);
    if (walk) stamp(cv, CO_ARM_E, 14 + [0, 2, 0, -2][f], ty + 1);
    if (sit) stamp(cv, CO_BENT, 12, ty + 1);
    stamp(cv, CO_HEAD_E, 6, top);
  } else {
    stamp(cv, ["RKKKKKKKKR"], 11, ty + 10);
    const [ll, rl] = CB_S_LEGS[f];
    stamp(cv, coLeg(nl - ll, true), 11, ty + 11);
    stamp(cv, coLeg(nl - rl, false), 16, ty + 11);
    stamp(cv, dir === "s" ? CO_TORSO_S : CO_TORSO_N, 10, ty);
    if (walk) {
      const [dl, dr] = CB_S_SWING[f];
      stamp(cv, CO_ARM, 7, ty + 1 + dl);
      stamp(cv, mirror(CO_ARM), 22, ty + 1 + dr);
    }
    if (sit && dir === "s") {
      stamp(cv, CO_BENT, 5, ty + 1);
      stamp(cv, mirror(CO_ARM_POCKET), 22, ty + 1);
    }
    if (sit && dir === "n") {
      stamp(cv, CO_ARM_POCKET, 7, ty + 1);
      stamp(cv, mirror(CO_ELBOW), 22, ty + 1);
    }
    stamp(cv, dir === "s" ? CO_HEAD_S : CO_HEAD_N, 6, top);
  }
  return cv.map((r) => r.join(""));
}

// Sleep, about 26 x 13 in the 32 x 16 cell: lying on his side, legs to the left, head on the right in profile with
// one closed eye, the coat over his body like a blanket.
const CO_SLEEP_HEAD = [
  "...RRRRRRRR...",
  ".RRHHJHHHHHRR.",
  "RHHHJHHHHHHHHR",
  "RHHHHHHHHHHJHR",
  "RHHHHHHLLLLLLO",
  "RHHHHHLLLLLLLO",
  "RHHHHLLLOOOLLO",
  "RHHLLLLTTLLLLO",
  "RRLLLLLLLLMMLO",
  ".OLLLLLLLLLLO.",
  "..OLLLLLLLLO..",
  "...OOOOOOOO...",
];
const CO_SLEEP_BODY = [
  ".......OOOOOOOOO",
  ".......OCCCDCCCC",
  "..RRRRROCCCCCDCC",
  ".OKKKKKOCCDCCCCC",
  "OXKKKKKOCCCCCCDC",
  "OXKQQKKOCDCCCCCC",
  "OXKKKKKOCCCCCCCC",
  ".ORRRRRODDDDDDDD",
  ".......OOOOOOOOO",
];
function coatSleep() {
  const cv = Array.from({ length: 13 }, () => Array(32).fill("."));
  stamp(cv, CO_SLEEP_BODY, 2, 4);
  stamp(cv, CO_SLEEP_HEAD, 15, 0);
  return cv.map((r) => r.join(""));
}

/** The rows of a Coat boy frame. @param {string} anim @param {string} dir @param {number} frame */
function coatRows(anim, dir, frame) {
  if (anim === "sleep") return atCell(coatSleep(), 15, 32, 16);
  return coatStand(anim, dir, frame);
}

// ---- GAME-052 (D234): Chibi girl. The third standing chibi human in the same 32 x 48 cell (sleep 32 x 16): short light
// brown bob with a cowlick and hair clips, big blue eyes, pink blush, open smile, white sailor blouse with a blue collar
// and a pink bow, blue pleated skirt with a white stripe, white socks, brown loafers. Original art after the concept
// picture, not traced. `sit` = standing as in the picture, holding a notebook in both hands. ----

// Head, 22 x 22 (x 5..26); the bob flares out beside the chin and ends on the shoulders.
const CG_HAIR_TOP = [
  "...........RRR........",
  "..........RHR.........",
  ".......RRRRRRRR.......",
  ".....RRHHJJJHHHRR.....",
  "...RRHHJJHHHHHHHHRR...",
  "..RHHHJHHHHHHHHHHHHR..",
  "..RHHHHHHHHHHHHHHHHR..",
];
const CG_HEAD_S = [
  ...CG_HAIR_TOP,
  ".RHHHHHHHHHGHHHHAHAHR.",
  ".RHKHKHHHHGHHHHHAAAHR.",
  ".RHKKKHHHGHHHHGHHHKHR.",
  ".RHHKLLHHHHLHHLLLWHHR.",
  ".RHAEEEEELLLLEEEEEHHR.",
  ".RHHEIIYELLLLEIIYEHHR.",
  ".RHHEIYYELLLLEIYYEHHR.",
  ".RHHEYYYELLLLEYYYEHHR.",
  ".RHHLVVVLLLLLLVVVLHHR.",
  ".RHHTTLLLMMMMLLLTTHHR.",
  "RHHHTTLLLLMMLLLLTTHHHR",
  "RHHGRLLLLLLLLLLLLRGHHR",
  "RHHHROOLLLLLLLLOORHHHR",
  "RRHHR..OOOOOOOO..RHHRR",
  ".RRR..............RRR.",
];
// Back of the head: all hair, a few strands.
const CG_HEAD_N = [
  ...CG_HAIR_TOP,
  ...Array.from(
    { length: 10 },
    (_, i) => ".R" + (i > 5 ? "HHHGHHHHHHHHHHGHHH" : "H".repeat(18)) + "R.",
  ),
  "RHHHHGHHHHHHHHHHGHHHHR",
  "RHHHHGHHHHGHHHHHGHHHHR",
  "RHHHHHHHHHGHHHHHHHHHHR",
  "RRHHRHHHHHHHHHHHHRHHRR",
  ".RRR.RRRRRRRRRRRR.RRR.",
];
// Side view, facing right: the bob at the back, one big eye, blush, the open mouth at the face edge.
const CG_HEAD_E = [
  ...CG_HAIR_TOP,
  ".RHHHHHHHHHHHHGHHHHR..",
  ".RHHHHHHKHKHHGHHHHHR..",
  ".RHHHHHHKKKHHHHHHHR...",
  ".RHHHHHHHKHHHHLHHLO...",
  ".RHHHHHHHHHEEEEELLO...",
  ".RHHHHHAAHHEIIYELLO...",
  ".RHHHHHAAHHEIYYELLO...",
  ".RHHHHHHHHHEYYYELLO...",
  ".RHHHHHHHHHLVVVLLLO...",
  ".RHHHHHHHHHTTLLLMMO...",
  "RHHHHHGHHHHTTLLLLMO...",
  "RHHHHHGHHHHLLLLLLO....",
  "RHHHHHHHHHRLLLLLO.....",
  "RRHHHHHHRR.OOOOO......",
  ".RRRRRRR..............",
];

// Sailor blouse, 12 x 6 (x 10..21; side 8 x 6, x 12..19): blue collar with a white stripe, pink bow.
const CG_TORSO_S = [
  "OCCCCCCCCCCO",
  "OCWCQQQQCWCO",
  "OCCWCQQCWCCO",
  "OWCKKNNKKCWO",
  "OWWKKNNKKWWO",
  "OSWKWWWWKWSO",
];
const CG_TORSO_N = [
  "OCCCCCCCCCCO",
  "OCCCCCCCCCCO",
  "OCCCCCCCCCCO",
  "OCWWWWWWWWCO",
  "OCCCCCCCCCCO",
  "OSWWWWWWWWSO",
];
const CG_TORSO_E = ["OOOOOOOO", "OCCCCCCO", "OCWWWCCO", "OCCCCKNO", "OWWWWKKO", "OSWWWWKO"];
// Pleated skirt, 16 x 6 (x 8..23; side 12 x 6, x 10..21), white stripe above the hem.
const CG_SKIRT = [
  "..OBBDBBBBDBBO..",
  ".OBBDBBBBBBDBBO.",
  "OBBBDBBDDBBDBBBO",
  "OWWWWWWWWWWWWWWO",
  "OBBDBBBDDBBBDBBO",
  "OOOOOOOOOOOOOOOO",
];
const CG_SKIRT_E = [
  "..OBBDBBDO..",
  ".OBBDBBDBBO.",
  "OBBDBBBDBBBO",
  "OWWWWWWWWWWO",
  "OBBDBBBDBBBO",
  "OOOOOOOOOOOO",
];
// Hanging arms (3 wide, left arm; the right arm is its mirror): puffed sleeve, blue cuff, hand.
const CG_ARM = [".OO", "OWW", "OWW", "OWS", "OCC", "OPP", "OOO"];
const CG_ARM_E = ["OWWO", "OWWO", "OWSO", "OCCO", "OPPO", "OOOO"];
// Both arms bent around the notebook, 18 x 9 (x 7..24): spiral on its left edge, a heart on the cover.
const CG_BOOK = [
  ".OO............OO.",
  "OWWO..........OWWO",
  "OWSO..........OSWO",
  "OWWSO........OSWWO",
  "OWWWOOOOOOOOOOWWWO",
  "OCCCZFFKFKFFFOCCCO",
  ".OPPZFFKKKFFFPPPO.",
  "..OPZFFFKFFFFPPO..",
  "...OOOOOOOOOOOO...",
];
const CG_BOOK_E = [
  "OWWO.....",
  "OWWO.OOOO",
  "OWWWOZFFO",
  "OWWWWOKFO",
  ".OSWCPPFO",
  "..OOOPPFO",
  "....OZFFO",
  "....OOOOO",
];
// The same pose from behind: only the bent elbows show (left side form, mirrored for the right).
const CG_ELBOW = [".OO", "OWW", "OWW", "OWW", "OWS", "OCC", ".OO"];

// One leg, 5 wide: `n` rows of skin, the striped sock, the loafer. The far leg of the side view has a darker sock.
const cgLeg = (n, far = false) => [
  ...Array(n).fill("OQQQO"),
  far ? "ODDDO" : "OCCCO",
  far ? "OSSSO" : "OWWWO",
  "OXXXO",
  "OOOOO",
];

/**
 * The drawing parts of a girl. `torso` and `skirt` are centred on the cell; `rest` stamps the arms of the `sit` pose as
 * [rows, x, y below the chin].
 * @typedef {{ head: Record<string, string[]>, torso: Record<string, string[]>, skirt: Record<string, string[]>,
 *   arm: string[], armE: string[], rest: Record<string, [string[], number, number][]>,
 *   leg: (n: number, far?: boolean) => string[], sleepHead: string[], sleepBody: string[] }} GirlParts
 */

/** The 48 rows of a standing, walking or resting girl. @param {GirlParts} g @param {string} anim @param {string} dir @param {number} frame */
function girlStand(g, anim, dir, frame) {
  const cv = Array.from({ length: 48 }, () => Array(32).fill("."));
  const walk = anim === "walk";
  const bob = walk && frame === 2 ? 1 : 0;
  const top = 10 + bob;
  const ty = top + 20;
  const f = walk ? frame : 0;
  const x0 = (/** @type {string[]} */ rows) => 16 - rows[0].length / 2;
  // The legs start behind the skirt, so a lifted foot only shortens the skin.
  const nl = 3 - bob;
  if (dir === "e") {
    const [bx, fx, bl, fl] = CB_E_LEGS[f];
    stamp(cv, g.leg(nl - bl, true), bx, ty + 11);
    stamp(cv, g.leg(nl - fl), fx, ty + 11);
  } else {
    const [ll, rl] = CB_S_LEGS[f];
    stamp(cv, g.leg(nl - ll), 11, ty + 11);
    stamp(cv, g.leg(nl - rl), 16, ty + 11);
  }
  stamp(cv, g.skirt[dir], x0(g.skirt[dir]), ty + 6);
  stamp(cv, g.torso[dir], x0(g.torso[dir]), ty);
  if (!walk) for (const [rows, x, y] of g.rest[dir]) stamp(cv, rows, x, ty + y);
  else if (dir === "e") stamp(cv, g.armE, 14 + [0, 2, 0, -2][f], ty + 2);
  else {
    const [dl, dr] = CB_S_SWING[f];
    const x = x0(g.torso[dir]) - 3;
    stamp(cv, g.arm, x, ty + 2 + dl);
    stamp(cv, mirror(g.arm), 29 - x, ty + 2 + dr);
  }
  stamp(cv, g.head[dir], 5, top);
  return cv.map((r) => r.join(""));
}

// Sleep, 28 x 13 in the 32 x 16 cell: lying down, legs to the left, head on the right, closed eyes.
const CG_SLEEP_HEAD = [
  "....RRRRRRR....",
  "..RRHHJJHHHRR..",
  ".RHHHJHHHHHHHR.",
  "RHHHHHHHHHHHHHR",
  "RHKHKHHHGHHAHAR",
  "RHKKKHHGHHHAAAR",
  "RHHKLLHHLLLLHHR",
  "RHHLLLLLLLLLHHR",
  "RHLUUULLLUUULHR",
  "RHTTLLLMLLLTTHR",
  "RHHLLLLLLLLLHHR",
  "RRHROOOOOOORHRR",
  ".RRR.......RRR.",
];
const CG_SLEEP_BODY = [
  "......OOOOOOOOO",
  ".....OBWBDBBOWW",
  ".OOOOOBWBBBDOWW",
  "OXWCQQBWBDBBOWW",
  "OXWCQQBWBBBDOWW",
  "OXOOOOBWBDBBOWW",
  "OXWCQQBWBBBDOWW",
  ".OOOOOBWBDBBOWW",
  "......OOOOOOOOO",
];
/** @type {GirlParts} */
const CG_PARTS = {
  head: { s: CG_HEAD_S, e: CG_HEAD_E, n: CG_HEAD_N },
  torso: { s: CG_TORSO_S, e: CG_TORSO_E, n: CG_TORSO_N },
  skirt: { s: CG_SKIRT, e: CG_SKIRT_E, n: CG_SKIRT },
  arm: CG_ARM,
  armE: CG_ARM_E,
  rest: {
    s: [[CG_BOOK, 7, 1]],
    e: [[CG_BOOK_E, 14, 2]],
    n: [
      [CG_ELBOW, 7, 1],
      [mirror(CG_ELBOW), 22, 1],
    ],
  },
  leg: cgLeg,
  sleepHead: CG_SLEEP_HEAD,
  sleepBody: CG_SLEEP_BODY,
};

/** The rows of a girl frame. @param {GirlParts} g @param {string} anim @param {string} dir @param {number} frame */
function girlRows(g, anim, dir, frame) {
  if (anim !== "sleep") return girlStand(g, anim, dir, frame);
  const cv = Array.from({ length: 13 }, () => Array(32).fill("."));
  stamp(cv, g.sleepBody, 2, 4);
  stamp(cv, g.sleepHead, 15, 0);
  return atCell(
    cv.map((r) => r.join("")),
    15,
    32,
    16,
  );
}

// ---- GAME-054 (D235): Dress girl. The Chibi girl's build with her own parts: black bob with a loose strand and a
// side-swept fringe, brown eyes, blush, a closed smile, a pink strap dress with a pale frill, bare arms, pale socks and
// pink shoes. Original art after the concept picture, not traced. `sit` = standing with both hands behind her back. ----

const DG_HAIR_TOP = [
  "......................",
  "........RRRRRR........",
  ".R...RRRHHHHHHRRR.....",
  "..RRRHHHJJJHHHHHHRR...",
  "...RHHJJJHHHHHHHHHHR..",
  "..RHHJHHHHHHHJHHHHHR..",
  ".RHHHHHHHHHHHJHHHHHHR.",
];
const DG_HEAD_S = [
  ...DG_HAIR_TOP,
  ".RHHHHHHHHHHHHJHHHHHR.",
  ".RHHHHHHHHHHHHHHHHHHR.",
  ".RHHHHJHHHHHHLHHHHHHR.",
  ".RHHLHHHHHLLLLLLHHHHR.",
  ".RHHEEEEELLLLEEEEEHHR.",
  ".RHHEIYYELLLLEIYYEHHR.",
  ".RHHEYEYELLLLEYEYEHHR.",
  ".RHHEVVVELLLLEVVVEHHR.",
  ".RHHLEEELLLLLLEEELHHR.",
  ".RHHTTLLLLLLLLLLTTHHR.",
  "RHHHTTLLLMLLMLLLTTHHHR",
  "RHHJRLLLLLMMLLLLLRJHHR",
  "RHHHROOLLLLLLLLOORHHHR",
  "RRHHR..OOOOOOOO..RHHRR",
  ".RRR..............RRR.",
];
const DG_HEAD_N = [
  ...DG_HAIR_TOP,
  ...Array.from(
    { length: 10 },
    (_, i) => ".R" + (i > 5 ? "HHHJHHHHHHHHHHJHHH" : "H".repeat(18)) + "R.",
  ),
  "RHHHHJHHHHHHHHHHJHHHHR",
  "RHHHHJHHHHJHHHHHJHHHHR",
  "RHHHHHHHHHJHHHHHHHHHHR",
  "RRHHRHHHHHHHHHHHHRHHRR",
  ".RRR.RRRRRRRRRRRR.RRR.",
];
const DG_HEAD_E = [
  ...DG_HAIR_TOP,
  ".RHHHHHHHHHHHHJHHHHR..",
  ".RHHHHHHHHHHHJHHHHHR..",
  ".RHHHHHJHHHHHHHHHHR...",
  ".RHHHHHJHHHHHHLHHLO...",
  ".RHHHHHHHHHEEEEELLO...",
  ".RHHHHHHHHHEIYYELLO...",
  ".RHHHHHHHHHEYEYELLO...",
  ".RHHHHHHHHHEVVVELLO...",
  ".RHHHHHHHHHLEEELLLO...",
  ".RHHHHHHHHHTTLLLLMO...",
  "RHHHHHJHHHHTTLLMMLO...",
  "RHHHHHJHHHHLLLLLLO....",
  "RHHHHHHHHHRLLLLLO.....",
  "RRHHHHHHRR.OOOOO......",
  ".RRRRRRR..............",
];
// Strap bodice, 10 x 6 (side 8 x 6), and the flared skirt with a pale frill above the hem.
const DG_TORSO_S = [
  "OQQQQQQQQO",
  "OQBQQQQBQO",
  "OQBQQQQBQO",
  "OBKKKKKKBO",
  "OBBBBBBBBO",
  "ODDDDDDDDO",
];
const DG_TORSO_E = ["OOOOOOOO", "OQQBQQQO", "OQQBQQQO", "OBKKKKBO", "OBBBBBBO", "ODDDDDDO"];
const DG_SKIRT = [
  "...OBBDBBDBBO...",
  "..OBBDBBBBDBBO..",
  ".OBBBDBBBBDBBBO.",
  "OBBDBBBBDBBBDBBO",
  "OKKKKKKKKKKKKKKO",
  "OOOOOOOOOOOOOOOO",
];
const DG_SKIRT_E = [
  "..OBBDBBBO..",
  ".OBBDBBBDBO.",
  "OBBDBBBDBBBO",
  "OBBDBBBDBBBO",
  "OKKKKKKKKKKO",
  "OOOOOOOOOOOO",
];
const DG_ARM = [".OO", "OQQ", "OQQ", "OQQ", "OQQ", "OPP", "OOO"];
const DG_ARM_E = ["OQQO", "OQQO", "OQQO", "OQQO", "OPPO", "OOOO"];
// Hands behind the back: bent elbows from the front, the forearm going back from the side, the joined hands from behind.
const DG_ELBOW = [".OO", "OQQ", "OQQ", "OQQ", "OQQ", ".OO"];
const DG_BACK_ARM_E = ["..OQQO", "..OQQO", ".OQQO.", "OQQO..", "OPPO..", "OOOO.."];
const DG_HANDS_N = ["OOO....OOO", "QQQOOOOQQQ", "OOQPPPPQOO", "..OOOOOO.."];
const dgLeg = (/** @type {number} */ n, far = false) => [
  ...Array(n + 1).fill("OQQQO"),
  far ? "ODDDO" : "OKKKO",
  "ONNNO",
  "OOOOO",
];
const DG_SLEEP_HEAD = [
  "....RRRRRRR....",
  "..RRHHJJHHHRR..",
  ".RHHHJHHHHHHHR.",
  "RHHHHHHHHHHHHHR",
  "RHHHHHHHHJHHHHR",
  "RHHHHHHHHHJHHHR",
  "RHHLHHHHLLLLHHR",
  "RHHLLLLLLLLLHHR",
  "RHLUUULLLUUULHR",
  "RHTTLLMMMLLTTHR",
  "RHHLLLLLLLLLHHR",
  "RRHROOOOOOORHRR",
  ".RRR.......RRR.",
];
const DG_SLEEP_BODY = [
  "......OOOOOOOOO",
  ".....OKBBDBBOBB",
  ".OOOOOKBBBBDOBB",
  "ONKQQQKBDBBBOBB",
  "ONKQQQKBBBDBOBB",
  "ONOOOOKBDBBBOBB",
  "ONKQQQKBBBBDOBB",
  ".OOOOOKBBDBBOBB",
  "......OOOOOOOOO",
];
/** @type {GirlParts} */
const DG_PARTS = {
  head: { s: DG_HEAD_S, e: DG_HEAD_E, n: DG_HEAD_N },
  torso: { s: DG_TORSO_S, e: DG_TORSO_E, n: DG_TORSO_S },
  skirt: { s: DG_SKIRT, e: DG_SKIRT_E, n: DG_SKIRT },
  arm: DG_ARM,
  armE: DG_ARM_E,
  rest: {
    s: [
      [DG_ELBOW, 8, 2],
      [mirror(DG_ELBOW), 21, 2],
    ],
    e: [[DG_BACK_ARM_E, 11, 2]],
    n: [
      [DG_ELBOW, 8, 2],
      [mirror(DG_ELBOW), 21, 2],
      [DG_HANDS_N, 11, 4],
    ],
  },
  leg: dgLeg,
  sleepHead: DG_SLEEP_HEAD,
  sleepBody: DG_SLEEP_BODY,
};

// ---- GAME-054 (D235): Suit boy. A standing chibi human in the same 32 x 48 cell (sleep 32 x 16): swept-up black hair,
// sunglasses, a smirk, a black suit with a white shirt and a black tie, dark shoes. Original art after the concept
// picture, not traced. `sit` = standing as in the picture: one hand at the ear, the other giving a thumbs up. ----

// Head, 20 x 20 (x 6..25).
const SB_HAIR_TOP = [
  "......RRRRRRR.......",
  "....RRHHHHHHHRRR....",
  "...RHHHJJJHHHHHHRR..",
  "..RHHJJHHHHHHHHHHHR.",
  "..RHJHHHHHHJJJHHHHR.",
  ".RHHHHHHJJJHHHHHHHR.",
  ".RHHHHHHHHHHHHHHHHR.",
];
const SB_HEAD_S = [
  ...SB_HAIR_TOP,
  ".RHHHLLLLLLLLHHHHHR.",
  ".RHHLLLLLLLLLLLHHHR.",
  ".RHLEELLLLLLLLEELHR.",
  ".RHLLLEELLLLEELLLHR.",
  "OGGGGGGGGGGGGGGGGGGO",
  "OLGIVGGGLLLLGIVGGGLO",
  "OLGVGGGGLLLLGVGGGGLO",
  "OLGGGGGGLLLLGGGGGGLO",
  "OLLGGGGLLLLLLGGGGLLO",
  "OLLLLLLLLLLLLMLLLLLO",
  "OOLLLLLLMMMMMLLLLLOO",
  "..OOLLLLLLLLLLLLOO..",
  "....OOOOOOOOOOOO....",
];
// Back of the head: hair, the ears and the nape.
const SB_HEAD_N = [
  ...SB_HAIR_TOP,
  ...Array(5).fill(".R" + "H".repeat(16) + "R."),
  ...Array(5).fill("OL" + "H".repeat(16) + "LO"),
  "OOL" + "H".repeat(14) + "LOO",
  "..OO" + "H".repeat(12) + "OO..",
  "....OOOOOOOOOOOO....",
];
// Side view, facing right: the ear under the glasses' arm, one lens, the smirk at the face edge.
const SB_HEAD_E = [
  ...SB_HAIR_TOP,
  ".RHHHHHHHHHHHLLLLO..",
  ".RHHHHHHHHHHLLLLLO..",
  ".RHHHHHHHHHLLEEELO..",
  ".RHHHHHHHHHLLLLLLO..",
  ".RHHHHHGGGGGGGGGGO..",
  ".RHHHHLLHLLGIVGGLO..",
  ".RHHHHLTHLLGVGGGLO..",
  ".RHHHHLLLLLGGGGGLO..",
  ".RHHHHLLLLLLGGGLLO..",
  ".RRHHHLLLLLLLLLLMO..",
  "...RRRLLLLLLLMMMLO..",
  ".....OOLLLLLLLLLO...",
  ".......OOOOOOOOO....",
];

// Suit jacket, 12 x 11 (x 10..21; side 8 x 11, x 12..19): lapels, shirt, tie, one button, pocket flaps.
const SB_TORSO_S = [
  "OKKWWWWWWKKO",
  "OKFFWAAWFFKO",
  "OKFFWAAWFFKO",
  "OKKFWAAWFKKO",
  "OKKFFAAFFKKO",
  "OKKKFFFFKKKO",
  "OKKKKSFKKKKO",
  "OKKKKKFKKKKO",
  "OKFFKKFKFFKO",
  "OKKKKKFKKKKO",
  "OOOOOOOOOOOO",
];
const SB_TORSO_N = ["OKKKWWWWKKKO", ...Array(9).fill("OKKKKKFKKKKO"), "OOOOOOOOOOOO"];
const SB_TORSO_E = [
  "OOOOOOOO",
  "OKKKKFWO",
  "OKKKKFAO",
  "OKKKKFAO",
  "OKKKKKFO",
  "OKKKKKFO",
  "OKKKKKKO",
  "OKKFFKKO",
  "OKKKKKKO",
  "OKKKKKKO",
  "OOOOOOOO",
];
const SB_ARM = [".OO", "OKK", "OKK", "OKK", "OKK", "OKK", "OWW", "OPP", "OOO"];
const SB_ARM_E = ["OKKO", "OKKO", "OKKO", "OKKO", "OWWO", "OPPO", "OPPO", "OOOO"];
// The raised arm (9 wide, left side): fingers at the ear, white cuff, sleeve down to the shoulder.
const SB_EAR = [
  "..OOO....",
  ".OPPPOO..",
  "OPPPPPO..",
  "OPPPPO...",
  ".OWWWO...",
  "..OKKO...",
  "..OKKKO..",
  "...OKKKO.",
  "....OKKKO",
  "....OKKKO",
  "....OOOOO",
];
// Thumbs up (10 wide, right side): the forearm bends up from the elbow, fist with the thumb on top.
const SB_THUMB = [
  ".....OO...",
  "....OPPO..",
  "....OPOOO.",
  "OO..OPPPPO",
  "KKO.OPPPPO",
  "KKKOOPPPPO",
  "KKKKOWWWO.",
  "OKKKKKKKO.",
  ".OKKKKKO..",
  "..OOOOO...",
];
/** One leg, 5 wide: suit trousers with the light rim outside, a dark shoe and its light sole. @param {number} n @param {string} row */
const sbLeg = (n, row) => [...Array(n).fill(row), "OXXXO", "ORRRO"];

/** The 48 rows of a standing, walking or resting Suit boy. @param {string} anim @param {string} dir @param {number} frame */
function suitStand(anim, dir, frame) {
  const cv = Array.from({ length: 48 }, () => Array(32).fill("."));
  const walk = anim === "walk";
  const bob = walk && frame === 2 ? 1 : 0;
  const top = 10 + bob;
  const ty = top + 20;
  const nl = 5 - bob;
  const f = walk ? frame : 0;
  if (dir === "e") {
    const [bx, fx, bl, fl] = CB_E_LEGS[f];
    stamp(cv, sbLeg(nl - bl, "RFFFO"), bx, ty + 11);
    stamp(cv, sbLeg(nl - fl, "RKKKO"), fx, ty + 11);
    stamp(cv, SB_TORSO_E, 12, ty);
    if (walk) stamp(cv, SB_ARM_E, 14 + [0, 2, 0, -2][f], ty + 1);
    stamp(cv, SB_HEAD_E, 6, top);
    if (!walk) stamp(cv, SB_THUMB, 16, ty + 1);
    return cv.map((r) => r.join(""));
  }
  const [ll, rl] = CB_S_LEGS[f];
  stamp(cv, sbLeg(nl - ll, "RKKKO"), 11, ty + 11);
  stamp(cv, sbLeg(nl - rl, "OKKKR"), 16, ty + 11);
  stamp(cv, dir === "s" ? SB_TORSO_S : SB_TORSO_N, 10, ty);
  if (walk) {
    const [dl, dr] = CB_S_SWING[f];
    stamp(cv, SB_ARM, 7, ty + 1 + dl);
    stamp(cv, mirror(SB_ARM), 22, ty + 1 + dr);
  }
  stamp(cv, dir === "s" ? SB_HEAD_S : SB_HEAD_N, 6, top);
  if (!walk && dir === "s") {
    stamp(cv, SB_EAR, 2, ty - 7);
    stamp(cv, SB_THUMB, 21, ty - 1);
  }
  if (!walk && dir === "n") {
    stamp(cv, mirror(SB_EAR), 21, ty - 7);
    stamp(cv, mirror(SB_THUMB), 1, ty - 1);
  }
  return cv.map((r) => r.join(""));
}

// Sleep, 26 x 13 in the 32 x 16 cell: lying down, legs to the left, the sunglasses still on.
const SB_SLEEP_HEAD = [
  "...RRRRRRRR...",
  ".RRHHHHJHHHRR.",
  "RHHHJJHHHHHHHR",
  "RHHHHHHJJHHHHR",
  "RHHHHHHHHHHHHR",
  "RHHLLLLLLLHHHR",
  "RHLLLLLLLLLLHR",
  "OGGGGGGGGGGGGO",
  "OLGVGGLLGVGGLO",
  "OLLGGLLLLGGLLO",
  ".OLLLLMMMLLLO.",
  "..OLLLLLLLLO..",
  "...OOOOOOOO...",
];
const SB_SLEEP_BODY = [
  ".......OOOOOOOO",
  ".......OKKKKKFW",
  "..RRRRROKKKKFWW",
  ".RKKKKKOKKKFWAA",
  "OXKKKKKOKKKFAAA",
  "OXOOOOOOKKKFWAA",
  "OXKKKKKOKKKKFWW",
  ".OOOOOOOKKKKKFW",
  ".......OOOOOOOO",
];
/** The rows of a Suit boy frame. @param {string} anim @param {string} dir @param {number} frame */
function suitRows(anim, dir, frame) {
  if (anim !== "sleep") return suitStand(anim, dir, frame);
  const cv = Array.from({ length: 13 }, () => Array(32).fill("."));
  stamp(cv, SB_SLEEP_BODY, 3, 4);
  stamp(cv, SB_SLEEP_HEAD, 15, 0);
  return atCell(
    cv.map((r) => r.join("")),
    15,
    32,
    16,
  );
}

// ---- GAME-055 (D236): the Dino, the Bell cat and the Bear kid. Three round standing critters about as tall as a
// character, in a 32 x 32 cell (sleep 32 x 16): big head, short body, stubby feet. Original art; the Bell cat is our own
// character. Back views are the front views with the face filled in. ----

/** The back of a front view: outline runs at both ends stay, everything between them becomes fur. @param {string[]} rows */
const furBack = (rows) =>
  rows.map((r) =>
    r.replace(/^(\.*O+)(.*?)(O+\.*)$/, (_, a, mid, b) => a + mid.replace(/[^S.]/g, "B") + b),
  );

/**
 * @typedef {[string[], number, number]} Part rows, x, y
 * @typedef {{ head: Record<string, Part[]>, body: Record<string, string[]>, behind: Record<string, Part[]>,
 *   over: Record<string, Part[]>, arm: string[], armX: number, armE: string[], rest: Record<string, Part[]>,
 *   restFeet: boolean, sleep: Part[] }} Critter
 */

const CR_FOOT = ["OBBBBO", "OBBBBO", "OBBBBO", "OOOOOO"];
const CR_FOOT_FAR = back(CR_FOOT, { B: "S" });
// Seated: the soles face the viewer, or the feet point forward in the side view.
const CR_SOLE = [".OOOO.", "OBBBBO", "OBPPBO", "OBBBBO", ".OOOO."];
const CR_SOLE_E = ["OOOOOO.", "BBBBBBO", "BBBBBBO", "OOOOOO."];
// Side view feet per walk frame: [far x, near x, far lifted, near lifted].
const CR_E_FEET = [
  [12, 14, 0, 0],
  [10, 16, 1, 0],
  [12, 14, 0, 0],
  [16, 10, 0, 1],
];

/** The rows of a critter frame. @param {Critter} c @param {string} anim @param {string} dir @param {number} frame */
function critterRows(c, anim, dir, frame) {
  const h = anim === "sleep" ? 16 : 32;
  const cv = Array.from({ length: h }, () => Array(32).fill("."));
  const put = (/** @type {Part[]} */ parts, dy = 0) => {
    for (const [rows, x, y] of parts) stamp(cv, rows, x, y + dy);
  };
  if (anim === "sleep") {
    put(c.sleep);
    return cv.map((r) => r.join(""));
  }
  const walk = anim === "walk";
  const f = walk ? frame : 0;
  const bob = f === 2 ? 1 : 0;
  const seated = !walk && c.restFeet;
  put(c.behind[dir], bob);
  if (!seated) {
    if (dir === "e") {
      const [far, near, fl, nl] = CR_E_FEET[f];
      stamp(cv, CR_FOOT_FAR, far, 28 - fl);
      stamp(cv, CR_FOOT, near, 28 - nl);
    } else {
      const [ll, rl] = walk ? CB_S_LEGS[f] : [0, 1];
      stamp(cv, CR_FOOT, 10, 28 - ll);
      stamp(cv, CR_FOOT, 16, 28 - rl);
    }
  }
  const body = c.body[dir];
  // A seated body reaches the floor.
  stamp(cv, body, 16 - body[0].length / 2, 19 + bob + (seated ? 3 : 0));
  if (seated) stamp(cv, [...body.slice(0, 5), body[4]], 16 - body[0].length / 2, 19);
  put(c.over[dir], bob);
  if (!walk) put(c.rest[dir]);
  else if (dir === "e") stamp(cv, c.armE, 14 + [0, 2, 0, -2][f], 20 + bob);
  else {
    const [dl, dr] = CB_S_SWING[f];
    stamp(cv, c.arm, c.armX, 20 + bob + dl);
    stamp(cv, mirror(c.arm), 29 - c.armX, 20 + bob + dr);
  }
  if (seated && dir === "s") {
    stamp(cv, CR_SOLE, 9, 27);
    stamp(cv, CR_SOLE, 17, 27);
  }
  if (seated && dir === "e") stamp(cv, CR_SOLE_E, 18, 28);
  put(c.head[dir], bob);
  return cv.map((r) => r.join(""));
}

const CR_ARM = [".OO", "OBB", "OBB", "OBB", "OBS", ".OO"];
const CR_ARM_E = ["OBBO", "OBBO", "OBBO", "OBSO", ".OO."];

// Dino: green, yellow back spikes, cream belly, angry brows, a fanged grin, a thick tail.
const DI_HEAD_S = [
  "..........OO..........",
  ".........OZZO.........",
  "......OOOOZZOOOO......",
  "....OOBHHHBBBBBBOO....",
  "...OBHHBBBBBBBBBBBO...",
  "..OBHBBBBBBBBBBBBBBO..",
  "..OBBBBBBBBBBBBBBBBO..",
  ".OBBBEBBBBBBBBBBEBBBO.",
  ".OBBBEEEBBBBBBEEEBBBO.",
  "OBBBBEIEBBBBBBEIEBBBBO",
  "OBTTBEEEBOOOOBEEEBTTBO",
  "OBTTTBBBOIMMIOBBBTTTBO",
  "OBBBBBBBBOMMOBBBBBBBBO",
  ".OSBBBBBBBOOBBBBBBBSO.",
  "..OOSSSSSSSSSSSSSSOO..",
  "....OOOOOOOOOOOOOO....",
];
const DI_HEAD_N = [...DI_HEAD_S.slice(0, 3), ...furBack(DI_HEAD_S.slice(3))];
const DI_HEAD_E = [
  "......OO..............",
  ".....OZZOOOOOO........",
  "..OO.OZOBHHHBBOO......",
  ".OZZOOBBHHBBBBBBOO....",
  ".OZZOBBBBBBBBBBBBBO...",
  "..OOBBBBBBBBBBBBBBBO..",
  "OOOBBBBBBBBBBBBBBBBO..",
  "OZZOBBBBBBBBEBBBBBBBO.",
  "OZZOBBBBBBBBEEEBBBBBO.",
  ".OOBBBBBBBBBEIEBBBBBBO",
  "..OBBBBBBBBBEEEBBOOOOO",
  "..OBBBBBBBTTBBBBBOIMIO",
  "..OBBBBBBTTTTBBBBBOMMO",
  "..OSBBBBBBTTBBBBBBBOO.",
  "...OOSSSSSSSSSSSSSOO..",
  ".....OOOOOOOOOOOOO....",
];
const DI_SPIKE = [".OO.", "OZZO", "OZZO", ".OO."];
const DI_BODY_S = [
  "OBBLLLLLLLLBBO",
  ...Array(3).fill("OBBLLLLLLLLBBO"),
  ...Array(4).fill("OBLLLLLLLLLLBO"),
  "OSBLLLLLLLLBSO",
  "OOOOOOOOOOOOOO",
];
const DI_BODY_N = [...Array(8).fill("OBBBBBBBBBBBBO"), "OSSBBBBBBBBSSO", "OOOOOOOOOOOOOO"];
const DI_BODY_E = [
  ...Array(4).fill("OBBBBBBBLLLO"),
  ...Array(4).fill("OBBBBBBLLLLO"),
  "OSSBBBBBLLLO",
  "OOOOOOOOOOOO",
];
const DI_TAIL_E = [
  "..OO......",
  ".OZZO.....",
  ".OOZOO..OO",
  "OBBOZZOOBB",
  "OBBBOOBBBB",
  ".OBBBBBBBB",
  "..OSSSSSSS",
  "...OOOOOOO",
];
const DI_TAIL_S = ["...OO", "..OBO", "OOBBO", "BBBBO", "SSSO.", "OOO.."];
const DI_TAIL_N = [
  "...OOOO...",
  "..OBZZBO..",
  "..OBZZBO..",
  ".OBBBBBBO.",
  ".OSBBBBSO.",
  "..OSSSSO..",
  "...OOOO...",
];
// Rest: both claws up, one foot stomping.
const DI_CLAW = [".OOO..", "OBBBO.", "OBBBBO", ".OBBBB", "..OBBB", "...OOO"];
const DI_CLAW_E = ["OOOOO..", "BBBBBO.", "BBBBBBO", "OOOBBBO", "...OOO."];

// Bell cat: our own white cat with green eyes, pink ears, a teal collar with a gold bell and a long tail.
const BC_HEAD_S = [
  ".OO................OO.",
  "OBBOO............OOBBO",
  "OBTBBOOOOOOOOOOOOBBTBO",
  "OBTTBBBBBBBBBBBBBBTTBO",
  "OBBBBBBBBBBBBBBBBBBBBO",
  "OBBBBBBBBBBBBBBBBBBBBO",
  "OBBBEEBBBBBBBBBBEEBBBO",
  "OBBEIEEBBBBBBBBEIEEBBO",
  "OBBEEEEBBBBBBBBEEEEBBO",
  "OBBBEEBBBBNNBBBBEEBBBO",
  "OBTTBBBBMBMMBMBBBBTTBO",
  "OBTTBBBBBMBBMBBBBBTTBO",
  ".OBBBBBBBBBBBBBBBBBBO.",
  "..OOSSSSSSSSSSSSSSOO..",
  "....OOOOOOOOOOOOOO....",
];
const BC_HEAD_N = [BC_HEAD_S[0], BC_HEAD_S[1], ...furBack(BC_HEAD_S.slice(2))].map((r, i) =>
  i === 2 ? "OBBBBOOOOOOOOOOOOBBBBO" : r,
);
const BC_HEAD_E = [
  ".....OO......OO.......",
  "....OBBO....OBBO......",
  "....OBTBOOOOOBTBO.....",
  "...OBBTBBBBBBBBBBO....",
  "..OBBBBBBBBBBBBBBBO...",
  ".OBBBBBBBBBBBBBBBBO...",
  ".OBBBBBBBBBBBEEBBBO...",
  ".OBBBBBBBBBBEIEEBBO...",
  ".OBBBBBBBBBBEEEEBBO...",
  ".OBBBBBBBBBBBEEBBNNO..",
  ".OBBBBBBBBBTTBBBMBBO..",
  ".OBBBBBBBBBTTBBBBMMO..",
  ".OBBBBBBBBBBBBBBBBO...",
  "..OOSSSSSSSSSSSSOO....",
  "....OOOOOOOOOOOO......",
];
const BC_BODY_S = [
  "OCCCCCCCCCCCCO",
  "OCCCCCAACCCCCO",
  "OBBBBBAABBBBBO",
  "OBBBLLLLLLBBBO",
  ...Array(4).fill("OBBLLLLLLLLBBO"),
  "OSBBLLLLLLBBSO",
  "OOOOOOOOOOOOOO",
];
const BC_BODY_N = [
  "OCCCCCCCCCCCCO",
  "OCCCCCCCCCCCCO",
  ...Array(6).fill("OBBBBBBBBBBBBO"),
  "OSSBBBBBBBBSSO",
  "OOOOOOOOOOOOOO",
];
const BC_BODY_E = [
  "OCCCCCCCCCCO",
  "OCCCCCCCCAAO",
  "OBBBBBBBBAAO",
  ...Array(5).fill("OBBBBBBBLLLO"),
  "OSSBBBBBLLLO",
  "OOOOOOOOOOOO",
];
const BC_TAIL = [
  ".OO....",
  "OBBO...",
  "OBBO...",
  "OBBO...",
  ".OBBOOO",
  "..OBBBB",
  "...OSSS",
  "....OOO",
];
// Rest, side view: a paw in the lap.
const CR_PAW_E = ["OBBO...", "OBBBOO.", ".OBBBBO", "..OOOO."];

// Bear kid: a small round face in a bear hood, a buttoned coat.
const BK_HEAD_S = [
  "...OO..............OO...",
  "..OBBOOOOOOOOOOOOOOBBO..",
  "..OBOBBBBBBBBBBBBBBOBO..",
  "...OBBHHBBBBBBBBBBBBO...",
  "..OBBHBBBBBBBBBBBBBBBO..",
  "..OBBBBBBBBBBBBBBBBBBO..",
  ".OBBBBBOOOOOOOOOOBBBBBO.",
  ".OBBBOOLLLLLLLLLLOOBBBO.",
  ".OBBOLLLLLLLLLLLLLLOBBO.",
  ".OBBOLLEELLLLLLEELLOBBO.",
  ".OBBOLLEELMLLMLEELLOBBO.",
  ".OBBOLTTLLLMMLLLTTLOBBO.",
  ".OSBBOLTLLLLLLLLTLOBBSO.",
  ".OSSBBOOLLLLLLLLOOBBSSO.",
  "..OSSSSSOOOOOOOOSSSSSO..",
  "...OOOOOOOOOOOOOOOOOO...",
];
const BK_HEAD_N = [...BK_HEAD_S.slice(0, 3), ...furBack(BK_HEAD_S.slice(3))];
const BK_HEAD_E = [
  "......OO..............",
  ".....OBBOOOOOOO.......",
  "....OOBBOBBBBBBOO.....",
  "...OBBOOBBBBBBBBBO....",
  "..OBBBHHBBBBBBBBBBO...",
  "..OBBHBBBBBBBBBBBBO...",
  ".OBBBBBBBBBBBOOOOOOO..",
  ".OBBBBBBBBBOOLLLLLLO..",
  ".OBBBBBBBBOLLLLLLLLO..",
  ".OBBBBBBBBOLLLEELLLO..",
  ".OBBBBBBBBOLLLEELLMO..",
  ".OBBBBBBBBOLLTTLLMLO..",
  ".OSBBBBBBBOLLTTLLLLO..",
  ".OSSBBBBBBBOOLLLLLOO..",
  "..OSSSSSSSSSSOOOOO....",
  "...OOOOOOOOOOOO.......",
];
const BK_BODY_S = [
  "OBBBBBBBOBBBBBBO",
  "OBBBBBEBOBEBBBBO",
  ...Array(5).fill("OBBBBBBBOBBBBBBO"),
  "OBBBBBBBOBEBBBBO",
  "OSSSSSSSOSSSSSSO",
  "OOOOOOOOOOOOOOOO",
];
const BK_BODY_N = [...Array(8).fill("OBBBBBBBBBBBBBBO"), "OSSSSSSSSSSSSSSO", "OOOOOOOOOOOOOOOO"];
const BK_BODY_E = [...Array(8).fill("OBBBBBBBBBBO"), "OSSSSSSSSSSO", "OOOOOOOOOOOO"];

// Sleep: the front head on the floor with closed eyes, the body low behind it.
const CR_LID = ["U..U", ".UU."];
const crSleepBody = (/** @type {string} */ belly) => [
  "....OOOOOOOO",
  "..OOBBBBBBBB",
  ".OBBBBBBBBBB",
  "OBBBBBBBBBBB",
  "OBBBBBBBBBBB",
  "OB" + belly.repeat(10),
  "OS" + belly.repeat(10),
  ".OOOOOOOOOOO",
];

/** @type {Record<string, Critter>} */
const CRITTERS = {
  dino: {
    head: {
      s: [[DI_HEAD_S, 5, 4]],
      e: [[DI_HEAD_E, 6, 4]],
      n: [
        [DI_HEAD_N, 5, 4],
        [DI_SPIKE, 14, 7],
        [DI_SPIKE, 14, 11],
        [DI_SPIKE, 14, 15],
      ],
    },
    body: { s: DI_BODY_S, e: DI_BODY_E, n: DI_BODY_N },
    behind: { s: [[DI_TAIL_S, 22, 23]], e: [[DI_TAIL_E, 2, 21]], n: [] },
    over: { s: [], e: [], n: [[DI_TAIL_N, 11, 22]] },
    arm: CR_ARM,
    armX: 7,
    armE: CR_ARM_E,
    rest: {
      s: [
        [DI_CLAW, 4, 18],
        [mirror(DI_CLAW), 22, 18],
      ],
      e: [[DI_CLAW_E, 19, 20]],
      n: [
        [DI_CLAW, 4, 18],
        [mirror(DI_CLAW), 22, 18],
      ],
    },
    restFeet: false,
    sleep: [
      [crSleepBody("L"), 0, 8],
      [[...DI_HEAD_S.slice(0, 3), ...furBack(DI_HEAD_S.slice(3))], 10, 0],
      [CR_LID, 14, 9],
      [CR_LID, 24, 9],
      [["TT", "TT"], 12, 11],
      [["TT", "TT"], 28, 11],
      [["MM"], 20, 12],
    ],
  },
  bell_cat: {
    head: { s: [[BC_HEAD_S, 5, 5]], e: [[BC_HEAD_E, 6, 5]], n: [[BC_HEAD_N, 5, 5]] },
    body: { s: BC_BODY_S, e: BC_BODY_E, n: BC_BODY_N },
    behind: { s: [[mirror(BC_TAIL), 22, 20]], e: [[BC_TAIL, 4, 20]], n: [[BC_TAIL, 3, 20]] },
    over: { s: [], e: [], n: [] },
    arm: CR_ARM,
    armX: 7,
    armE: CR_ARM_E,
    rest: {
      s: [
        [CR_ARM, 7, 21],
        [mirror(CR_ARM), 22, 21],
      ],
      e: [[CR_PAW_E, 15, 21]],
      n: [
        [CR_ARM, 7, 21],
        [mirror(CR_ARM), 22, 21],
      ],
    },
    restFeet: true,
    sleep: [
      [crSleepBody("B"), 0, 8],
      [[...BC_HEAD_S.slice(0, 4), ...furBack(BC_HEAD_S.slice(4))], 10, 1],
      [CR_LID, 13, 8],
      [CR_LID, 25, 8],
      [["NN"], 20, 10],
      [["MM"], 20, 12],
      [["TT", "TT"], 12, 11],
      [["TT", "TT"], 28, 11],
    ],
  },
  bear_kid: {
    head: { s: [[BK_HEAD_S, 4, 4]], e: [[BK_HEAD_E, 6, 4]], n: [[BK_HEAD_N, 4, 4]] },
    body: { s: BK_BODY_S, e: BK_BODY_E, n: BK_BODY_N },
    behind: { s: [], e: [], n: [] },
    over: { s: [], e: [], n: [] },
    arm: CR_ARM,
    armX: 6,
    armE: CR_ARM_E,
    rest: {
      s: [
        [CR_ARM, 6, 21],
        [mirror(CR_ARM), 23, 21],
      ],
      e: [[CR_PAW_E, 15, 21]],
      n: [
        [CR_ARM, 6, 21],
        [mirror(CR_ARM), 23, 21],
      ],
    },
    restFeet: true,
    sleep: [
      [crSleepBody("B"), 0, 8],
      [BK_HEAD_S.map((r) => r.replace(/EE/g, "LL")), 8, 0],
      [["UUU"], 14, 10],
      [["UUU"], 23, 10],
    ],
  },
};

// ---- GAME-055 (D236): the Kung fu kid, the Detective kid and the Magician. Three original standing humans in the
// 32 x 48 cell (sleep 32 x 16), our own characters with their own names, shapes and colours. One shared stand. ----

/**
 * @typedef {{ headS: string[], headE: string[], torsoS: string[], torsoN: string[], torsoE: string[], arm: string[],
 *   armE: string[], leg: string, legFar: string, cape: Part[], capeN: Part[], capeE: Part[], restS: Part[], restE: Part[],
 *   restHidesRight: boolean, restHidesLeft: boolean, sleepHead: string[], sleep: Record<string, string>, hair: string }} Kid
 */

const KID_TY = 30;
/** One leg, 5 wide, with its shoe. @param {number} n @param {string} row */
const kidLeg = (n, row) => [...Array(n).fill(row), "OXXXO", "OOOOO"];

/** The 48 rows of a standing, walking or resting kid. @param {Kid} k @param {string} anim @param {string} dir @param {number} frame */
function kidStand(k, anim, dir, frame) {
  const cv = Array.from({ length: 48 }, () => Array(32).fill("."));
  const walk = anim === "walk";
  const f = walk ? frame : 0;
  const bob = f === 2 ? 1 : 0;
  const ty = KID_TY + bob;
  const nl = 5 - bob;
  const put = (/** @type {Part[]} */ parts) => {
    for (const [rows, x, y] of parts) stamp(cv, rows, x, y + bob);
  };
  if (dir === "e") {
    const [bx, fx, bl, fl] = CB_E_LEGS[f];
    stamp(cv, kidLeg(nl - bl, k.legFar), bx, ty + 11);
    stamp(cv, kidLeg(nl - fl, k.leg), fx, ty + 11);
    stamp(cv, k.torsoE, 12, ty);
    if (walk) stamp(cv, k.armE, 14 + [0, 2, 0, -2][f], ty + 1);
    put(k.capeE);
    stamp(cv, k.headE, 6, ty - 19);
    if (!walk) put(k.restE);
    return cv.map((r) => r.join(""));
  }
  const [ll, rl] = CB_S_LEGS[f];
  stamp(cv, kidLeg(nl - ll, k.leg), 11, ty + 11);
  stamp(cv, kidLeg(nl - rl, mirror([k.leg])[0]), 16, ty + 11);
  stamp(cv, dir === "s" ? k.torsoS : k.torsoN, 10, ty);
  const [dl, dr] = walk ? CB_S_SWING[f] : [0, 0];
  const n = dir === "n";
  // From behind the resting arms swap sides.
  if (walk || !(n ? k.restHidesRight : k.restHidesLeft)) stamp(cv, k.arm, 7, ty + 1 + dl);
  if (walk || !(n ? k.restHidesLeft : k.restHidesRight)) stamp(cv, mirror(k.arm), 22, ty + 1 + dr);
  put(n ? k.capeN : k.cape);
  const head = n
    ? back(k.headS, { L: k.hair, E: k.hair, I: k.hair, M: k.hair, T: k.hair, G: k.hair })
    : k.headS;
  stamp(cv, head, 6, ty - 19);
  if (!walk)
    put(
      n
        ? k.restS.map(
            ([rows, x, y]) => /** @type {Part} */ ([mirror(rows), 32 - x - rows[0].length, y]),
          )
        : k.restS,
    );
  return cv.map((r) => r.join(""));
}

// Asleep: lying down, legs to the left. c top, l leg, x shoe.
const KID_SLEEP_BODY = [
  ".......OOOOOOOO",
  ".......Occccccc",
  "..OOOOOOccccccc",
  ".OlllllOccccccc",
  "OxlllllOccccccc",
  "OxOOOOOOccccccc",
  "OxlllllOccccccc",
  ".OOOOOOOccccccc",
  ".......OOOOOOOO",
];
/** The rows of a kid frame. @param {Kid} k @param {string} anim @param {string} dir @param {number} frame */
function kidRows(k, anim, dir, frame) {
  if (anim !== "sleep") return kidStand(k, anim, dir, frame);
  const cv = Array.from({ length: 13 }, () => Array(32).fill("."));
  stamp(cv, back(KID_SLEEP_BODY, k.sleep), 3, 4);
  stamp(cv, k.sleepHead, 15, 0);
  return atCell(
    cv.map((r) => r.join("")),
    15,
    32,
    16,
  );
}

// Kung fu kid: two hair buns, a red headband with tails, a white suit with teal trim and a red belt.
const KF_HEAD_S = [
  "..OOO..........OOO..",
  ".OHHHO........OHHHO.",
  ".OHJHOOOOOOOOOOHJHO.",
  ".OHHOHHHHHHHHHHOHHO.",
  "..OOHHJJHHHHHHHHOO..",
  ".OHHHJHHHHHHHHHHHHO.",
  ".OHHHHHHHHHHHHHHHHO.",
  ".OBBBBBBBBBBBBBBBBO.",
  ".OBBBBBBBBBBBBBBBBO.",
  ".OHHLHHLLLHHLLLHHHO.",
  ".OHLLLLLLLLLLLLLLHO.",
  ".OHLLEELLLLLLEELLHO.",
  ".OLLLEILLLLLLEILLLO.",
  ".OLLLEELLLLLLEELLLO.",
  ".OLTTLLLLLLLLLLTTLO.",
  ".OLTTLLLLMMLLLLTTLO.",
  "..OLLLLLLLLLLLLLLO..",
  "...OLLLLLLLLLLLLO...",
  "....OOOOOOOOOOOO....",
];
const KF_HEAD_E = [
  ".....OOO............",
  "....OHHHO...........",
  "....OHJHOOOOOOO.....",
  "....OHHOHHHHHHHO....",
  "....OOOHHJJHHHHHO...",
  "...OHHHHJHHHHHHHO...",
  "...OHHHHHHHHHHHHO...",
  ".OOOBBBBBBBBBBBBO...",
  "OBBBBBBBBBBBBBBBO...",
  "OBOOHHHHHHHLHHLLO...",
  ".O.OHHHHHLLLLLLLO...",
  "...OHHHHLLLLLEELO...",
  "...OHHHLLLLLLEILO...",
  "...OHHLLLLLLLEELO...",
  "...OHHLLLLTTLLLLO...",
  "....OHLLLLTTLLLMO...",
  "....OLLLLLLLLLLO....",
  ".....OLLLLLLLLO.....",
  "......OOOOOOOO......",
];
const KF_BELT = ["OBBBVVBBBBBO", "OWWWBWBWWWWO", "OWWWBWBWWWWO", "OSSSSSSSSSSO", "OOOOOOOOOOOO"];
const KF_PALM = [
  "..OOO....",
  ".OPPPO...",
  "OPPPPO...",
  "OPPPPO...",
  ".ODDDO...",
  "..OWWO...",
  "..OWWWO..",
  "...OWWWO.",
  "....OWWWO",
  "....OWWWO",
  "....OOOOO",
];
const KF_FIST = [
  "....OOO.",
  "...OPPPO",
  "OO.OPPPO",
  "WWOOPPPO",
  "WWWODDO.",
  "OWWWWWO.",
  ".OWWWO..",
  "..OOO...",
];
const KF_PUNCH = ["OOOOOOOO..", "OWWWWDOOO.", "OWWWWDPPPO", "OOOOOOPPPO", "......OOO."];

// Detective kid: auburn hair, freckles, a green check cap and shoulder cape, a magnifying glass.
const DK_HEAD_S = [
  "......OOO..OOO......",
  ".....ODDDOODDDO.....",
  "....OOODDAADDOOO....",
  "...OOCCCCDDCCCCOO...",
  "..OCCDCCCDDCCCDCCO..",
  "..OCCDCCCDDCCCDCCO..",
  ".ODDDDDDDDDDDDDDDDO.",
  ".OCCDCCCCDDCCCCDCCO.",
  "ODDDDDDDDDDDDDDDDDDO",
  ".OOOOOOOOOOOOOOOOOO.",
  ".OHHLLHHLLLLHHLLHHO.",
  ".OHLLEELLLLLLEELLHO.",
  ".OHLLEILLLLLLEILLHO.",
  ".OHLLEELLLLLLEELLHO.",
  ".OHLTLTLLLLLLTLTLHO.",
  ".OHHLLLLLMMLLLLLHHO.",
  ".OHHLLLLLLLLLLLLHHO.",
  ".OHHOLLLLLLLLLLOHHO.",
  "..OO.OOOOOOOOOO.OO..",
];
const DK_HEAD_E = [
  "......OOO..OOO......",
  ".....ODDDOODDDO.....",
  "....OOODDAADDOOO....",
  "....OCCCCDCCCCCO....",
  "...OCCDCCDCCCDCCO...",
  "...OCCDCCDCCCDCCO...",
  "...ODDDDDDDDDDDDO...",
  ".OOOCCDCCDCCCDCCOOO.",
  "ODDDDDDDDDDDDDDDDDDO",
  ".OOOOOOOOOOOOOOOOOO.",
  "...OHHHHHHHLLHHLO...",
  "...OHHHHHHLLLEELO...",
  "...OHHHHHLLLLEILO...",
  "...OHHHHHLLLLEELO...",
  "...OHHHHLLLTLTLLO...",
  "...OHHHHLLLLLLLMO...",
  "...OHHHHLLLLLLLO....",
  "....OHHOLLLLLLO.....",
  ".....OO.OOOOOO......",
];
const DK_CAPE = [
  "..OCCCCAACCCCO..",
  ".OCCDCCAACCDCCO.",
  "OCCCDCCNNCCDCCCO",
  "OCCCDCCCCCCDCCCO",
  "ODDDDDDDDDDDDDDO",
  "OOOOOOOOOOOOOOOO",
];
const DK_CAPE_E = [
  "..OCCCCAO.",
  ".OCCDCCAO.",
  "OCCCDCCCCO",
  "OCCCDCCCCO",
  "ODDDDDDDDO",
  "OOOOOOOOOO",
];
const DK_LENS = [
  "..OOOO..",
  ".OZZZZO.",
  "OZVVIVZO",
  "OZVVVIZO",
  "OZVVVVZO",
  ".OZZZZO.",
  "..OZZO..",
  "..OPPPO.",
  ".OPPPPO.",
  "..OCCO..",
  ".OCCCO..",
  "OCCCO...",
  "OOOO....",
];

// Magician: a night-blue top hat with a gold star, a curled grey moustache, a plum tailcoat, a star wand.
const MG_HAT = [
  ".....OOOOOOOOOO.....",
  "....OKKJJKKKKKKO....",
  "....OKJKKKKKKKKO....",
  "....OKJKKKKKKKKO....",
  "....OKKKKKSKKKKO....",
  "....OCCCCSSSCCCO....",
  "....OCCCCCSCCCCO....",
  ".OOOKKKKKKKKKKKKOOO.",
  "OKKKKKKKKKKKKKKKKKKO",
  ".OOOOOOOOOOOOOOOOOO.",
];
const MG_HEAD_S = [
  ...MG_HAT,
  "..OGGLLLLLLLLLLGGO..",
  "..OGLLEELLLLEELLGO..",
  "..OGLLEILLLLEILLGO..",
  "..OLLLEELLLLEELLLO..",
  "..OLTTLLLLLLLLTTLO..",
  "..OLGLGGGLLGGGLGLO..",
  "..OLLGGLGGGGLGGLLO..",
  "...OLLLLLMMLLLLLO...",
  "....OOOOOOOOOOOO....",
];
const MG_HEAD_E = [
  ...MG_HAT,
  "...OGGGGGLLLLLLLO...",
  "...OGGGGLLLLLEELO...",
  "...OGGGLLLLLLEILO...",
  "...OGGLLLLLLLEELO...",
  "...OGLLLLTTLLLLLO...",
  "...OLLLLLTTGLGGGO...",
  "...OLLLLLLLLGGGLO...",
  "....OLLLLLLLLLMO....",
  ".....OOOOOOOOOO.....",
];
const MG_WAND = [
  "...OOO...",
  "..OSSSO..",
  "..OSSSO..",
  "...OWO...",
  "...OKO...",
  "...OKO...",
  "..OWWWO..",
  "..OWWWO..",
  "..OCCO...",
  ".OCCCO...",
  "OCCCO....",
  "OOOO.....",
];
/** The other hand on the hip, left side. */
const KID_HIP = back(CO_ELBOW, { D: "C" });
/** A sleeve reaching forward, side view. */
const KID_REACH = ["OOOOOO", "OCCCCC", "OCCCCC", "OOOOOO"];

/** @type {Record<string, Kid>} */
const KIDS = {
  kungfu_kid: {
    headS: KF_HEAD_S,
    headE: KF_HEAD_E,
    torsoS: [
      "OWWDPPPPDWWO",
      "OWWWDPPDWWWO",
      "OWWWWDDWWWWO",
      "OWWWWWDWWWWO",
      "OWWWWWWDWWWO",
      "OBBBBBBBBBBO",
      ...KF_BELT,
    ],
    torsoN: [
      "ODDDDDDDDDDO",
      ...Array(4).fill("OWWWWWWWWWWO"),
      "OBBBBBBBBBBO",
      "OBBBBBBBBBBO",
      ...Array(2).fill("OWWWWWWWWWWO"),
      "OSSSSSSSSSSO",
      "OOOOOOOOOOOO",
    ],
    torsoE: [
      "OOOOOOOO",
      "OWWWWWDO",
      "OWWWWWDO",
      "OWWWWDWO",
      "OWWWWDWO",
      "OBBBBBBO",
      "OBBBBVBO",
      "OWWWWBWO",
      "OWWWWBWO",
      "OSSSSSSO",
      "OOOOOOOO",
    ],
    arm: [".OO", "OWW", "OWW", "OWW", "OWS", "ODD", "OPP", "OPP", "OOO"],
    armE: ["OWWO", "OWWO", "OWWO", "OWSO", "ODDO", "OPPO", "OPPO", "OOOO"],
    leg: "OWWWO",
    legFar: "OSSSO",
    cape: [],
    capeN: [],
    capeE: [],
    restS: [
      [KF_PALM, 2, 23],
      [KF_FIST, 21, 29],
    ],
    restE: [[KF_PUNCH, 14, 31]],
    restHidesRight: true,
    restHidesLeft: true,
    sleepHead: [
      "..OO......OO..",
      ".OHHOOOOOOHHO.",
      ".OHHHHHHHHHHO.",
      "OHHJJHHHHHHHHO",
      "OHHHHHHHHHHHHO",
      "OBBBBBBBBBBBBO",
      "OHHLLHHLLHLLHO",
      "OHLLLLLLLLLLHO",
      "OLUUULLLLUUULO",
      "OLTTLLLLLLTTLO",
      ".OLLLLMMLLLLO.",
      "..OLLLLLLLLO..",
      "...OOOOOOOO...",
    ],
    sleep: { c: "W", l: "S", x: "X" },
    hair: "H",
  },
  detective_kid: {
    headS: DK_HEAD_S,
    headE: DK_HEAD_E,
    torsoS: [
      "OCCCCAACCCCO",
      ...Array(5).fill("OCCCCCCCCCCO"),
      "OCCCCNCCCCCO",
      "OCDDCCCCDDCO",
      "OCCCCNCCCCCO",
      "ODDDDDDDDDDO",
      "OOOOOOOOOOOO",
    ],
    torsoN: [
      ...Array(6).fill("OCCCCCCCCCCO"),
      "ODDDDDDDDDDO",
      ...Array(2).fill("OCCCCDCCCCCO"),
      "ODDDDDDDDDDO",
      "OOOOOOOOOOOO",
    ],
    torsoE: [
      "OOOOOOOO",
      ...Array(5).fill("OCCCCCCO"),
      "OCCCCCNO",
      "OCDDCCCO",
      "OCCCCCNO",
      "ODDDDDDO",
      "OOOOOOOO",
    ],
    arm: [".OO", "OCC", "OCC", "OCC", "OCC", "OCC", "ODD", "OPP", "OOO"],
    armE: ["OCCO", "OCCO", "OCCO", "OCCO", "OCCO", "ODDO", "OPPO", "OOOO"],
    leg: "OFFFO",
    legFar: "OXXXO",
    cape: [[DK_CAPE, 8, 30]],
    capeN: [[back(DK_CAPE, { A: "C", N: "C" }), 8, 30]],
    capeE: [[DK_CAPE_E, 11, 30]],
    restS: [
      [DK_LENS, 22, 22],
      [KID_HIP.map((r) => r + r[4]), 4, 31],
    ],
    restE: [
      [KID_REACH, 17, 32],
      [DK_LENS, 23, 22],
    ],
    restHidesRight: true,
    restHidesLeft: true,
    sleepHead: [
      "......OO......",
      "...OOOCCOOO...",
      "..OCCCDDCCCO..",
      ".OCDCCDDCCDCO.",
      "ODDDDDDDDDDDDO",
      "OOOOOOOOOOOOOO",
      "OHHLLLLLLLLHHO",
      "OHLLLLLLLLLLHO",
      "OHUUULLLLUUUHO",
      "OHLTLTLLTLTLHO",
      ".OHLLLMMLLLHO.",
      "..OLLLLLLLLO..",
      "...OOOOOOOO...",
    ],
    sleep: { c: "C", l: "F", x: "X" },
    hair: "H",
  },
  magician: {
    headS: MG_HEAD_S,
    headE: MG_HEAD_E,
    torsoS: [
      "OCCDWNNWDCCO",
      "OCCDWWWWDCCO",
      "OCCCDWWDCCCO",
      "OCCCDWWDCCCO",
      "OCCCCDDCCCCO",
      "OCCCCSSCCCCO",
      "OCCCCDDCCCCO",
      "OCCCCSSCCCCO",
      "OCCCDKKDCCCO",
      "OCCDKKKKDCCO",
      "OOOOOOOOOOOO",
    ],
    torsoN: [
      "ODDDDDDDDDDO",
      ...Array(6).fill("OCCCCCCCCCCO"),
      "OCCCSDDSCCCO",
      ...Array(2).fill("OCCCCDDCCCCO"),
      "OOOOOOOOOOOO",
    ],
    torsoE: [
      "OOOOOOOO",
      "OCCCCDNO",
      "OCCCCDWO",
      "OCCCCDWO",
      "OCCCCCDO",
      "OCCCCCSO",
      "OCCCCCDO",
      "OCCCCCSO",
      "OCCCCDKO",
      "OCCCDKKO",
      "OOOOOOOO",
    ],
    arm: [".OO", "OCC", "OCC", "OCC", "OCC", "ODD", "OWW", "OWW", "OOO"],
    armE: ["OCCO", "OCCO", "OCCO", "OCCO", "ODDO", "OWWO", "OWWO", "OOOO"],
    leg: "OKKKO",
    legFar: "ONNNO",
    cape: [],
    capeN: [],
    capeE: [],
    restS: [
      [MG_WAND, 22, 22],
      [KID_HIP, 5, 31],
    ],
    restE: [
      [KID_REACH, 16, 31],
      [MG_WAND, 22, 22],
    ],
    restHidesRight: true,
    restHidesLeft: true,
    sleepHead: [
      "...OOOOOOOO...",
      "...OKJKKKKO...",
      "...OKKKKKKO...",
      "...OCCSSCCO...",
      "OOOOKKKKKKOOOO",
      "OKKKKKKKKKKKKO",
      "OOOOOOOOOOOOOO",
      "OGLLLLLLLLLLGO",
      "OLUUULLLLUUULO",
      "OLTTLGLLGLTTLO",
      ".OLLGGGGGGLLO.",
      "..OLLLLLLLLO..",
      "...OOOOOOOO...",
    ],
    sleep: { c: "C", l: "K", x: "X" },
    hair: "G",
  },
};

/** @param {string} id @param {string} anim @param {string} dir @param {number} frame */
function fullRows(id, anim, dir, frame) {
  if (id === "chibi_boy") return chibiRows(anim, dir, frame);
  if (id === "coat_boy") return coatRows(anim, dir, frame);
  if (id === "chibi_girl") return girlRows(CG_PARTS, anim, dir, frame);
  if (id === "dress_girl") return girlRows(DG_PARTS, anim, dir, frame);
  if (id === "suit_boy") return suitRows(anim, dir, frame);
  if (SHAPE[id] === "kid") return kidRows(KIDS[id], anim, dir, frame);
  if (SHAPE[id] === "critter") return critterRows(CRITTERS[id], anim, dir, frame);
  if (id === "butterfly") {
    if (anim === "walk") {
      const [shape, y1] = BF_GAIT[frame];
      const set =
        dir === "e"
          ? BF_E
          : dir === "s"
            ? BF_S
            : {
                ...BF_S,
                open: back(BF_S.open, { L: "S" }),
                half: back(BF_S.half, { L: "S" }),
                closed: back(BF_S.closed, { L: "S" }),
              };
      return at(set[shape], y1);
    }
    if (anim === "sit") return at(BF_SIT[dir], 15);
    return at(BF_SLEEP, 15);
  }
  if (SHAPE[id] === "snake") {
    if (anim === "walk") {
      if (dir === "e") return at(snakeWalkE(frame), 15);
      const head = dir === "s" ? SN_HEAD_S : back(SN_HEAD_S, { E: "B", T: "B", N: "B" });
      const tail = SN_TAIL_S[frame];
      return at([...head, ...(dir === "s" ? tail : back(tail, { L: "S" }))], 15);
    }
    if (anim === "sit") {
      if (dir === "e") return at(SN_SIT_E, 15);
      const head = dir === "s" ? SN_HEAD_S : back(SN_HEAD_S, { E: "B", T: "B", N: "B" });
      const body = dir === "s" ? SN_SIT_BODY : back(SN_SIT_BODY, { L: "S" });
      return at([...head, ...body], 15);
    }
    return at(SN_SLEEP, 15);
  }
  const base = dir === "e" ? SM_E : dir === "s" ? SM_S : back(SM_S, { E: "B", N: "B" });
  if (anim === "walk")
    return at([base, SM_SQUASH(base), SM_STRETCH(base), SM_SQUASH(base)][frame], 15);
  if (anim === "sit")
    return at(
      dir === "e"
        ? [...SM_E.slice(0, 8), ...SM_SIT_S.slice(8)]
        : dir === "s"
          ? SM_SIT_S
          : back(SM_SIT_S, { E: "B" }),
      15,
    );
  return at(SM_SLEEP, 15);
}

/**
 * Allowed visible height [lo, hi] per animation and the allowed lowest opaque row `y1` of walk frames, per pet.
 * Every sit and sleep frame touches row 15. The 4 starter pets are pinned as literals in pets.test.ts too.
 */
export const PET_BANDS = {
  cat_orange: { walk: [10, 14], sit: [8, 14], sleep: [5, 12], walkY1: [15, 15] },
  cat_black: { walk: [10, 14], sit: [8, 14], sleep: [5, 12], walkY1: [15, 15] },
  shiba: { walk: [10, 14], sit: [8, 14], sleep: [5, 12], walkY1: [15, 15] },
  corgi: { walk: [10, 14], sit: [8, 14], sleep: [5, 12], walkY1: [15, 15] },
  butterfly: { walk: [7, 8], sit: [8, 8], sleep: [5, 5], walkY1: [12, 13] },
  snake: { walk: [8, 9], sit: [9, 10], sleep: [6, 6], walkY1: [15, 15] },
  snowman: { walk: [12, 14], sit: [12, 12], sleep: [10, 10], walkY1: [15, 15] },
  chibi_boy: { walk: [36, 40], sit: [36, 42], sleep: [13, 13], walkY1: [47, 47] },
  coat_boy: { walk: [36, 40], sit: [36, 42], sleep: [12, 14], walkY1: [47, 47] },
  snake_white: { walk: [8, 9], sit: [9, 10], sleep: [6, 6], walkY1: [15, 15] },
  chibi_girl: { walk: [36, 40], sit: [36, 42], sleep: [13, 13], walkY1: [47, 47] },
  dress_girl: { walk: [36, 40], sit: [36, 42], sleep: [13, 13], walkY1: [47, 47] },
  suit_boy: { walk: [36, 40], sit: [36, 42], sleep: [13, 13], walkY1: [47, 47] },
  dino: { walk: [26, 28], sit: [26, 30], sleep: [14, 16], walkY1: [31, 31] },
  bell_cat: { walk: [25, 28], sit: [25, 28], sleep: [14, 16], walkY1: [31, 31] },
  bear_kid: { walk: [26, 28], sit: [26, 28], sleep: [14, 16], walkY1: [31, 31] },
  kungfu_kid: { walk: [36, 37], sit: [37, 37], sleep: [13, 13], walkY1: [47, 47] },
  detective_kid: { walk: [36, 37], sit: [37, 37], sleep: [13, 13], walkY1: [47, 47] },
  magician: { walk: [36, 37], sit: [37, 37], sleep: [13, 13], walkY1: [47, 47] },
};

/** All 16 rows of a pet frame (rows of 16 letters and dots). @param {string} id @param {string} anim @param {string} dir @param {number} frame */
export function gridRows(id, anim, dir, frame) {
  if (
    id === "butterfly" ||
    SHAPE[id] === "snake" ||
    id === "snowman" ||
    id === "chibi_boy" ||
    id === "coat_boy" ||
    id === "chibi_girl" ||
    id === "dress_girl" ||
    id === "suit_boy" ||
    SHAPE[id] === "critter" ||
    SHAPE[id] === "kid"
  )
    return fullRows(id, anim, dir, frame);
  const shape = SHAPES[SHAPE[id]];
  if (anim === "walk") {
    const view = shape[dir];
    const gait = (dir === "e" ? GAIT_E : GAIT_FRONT)[frame];
    return bottomAlign([...view.top, ...legRows(view, gait)]);
  }
  if (anim === "sit") {
    if (dir === "e") return bottomAlign([...shape.headE, ...SIT_BODY_E]);
    const body = dir === "s" ? SIT_BODY_S : SIT_BODY_N;
    return bottomAlign([...shape[dir].top.slice(0, 6), ...body]);
  }
  return bottomAlign([shape.earsSleep, ...SLEEP_BODY]);
}

/** 16 keys per pet: walk s/e/n 0..3, sit s/e/n, sleep; then the shared shadow (`w` is the mirrored `e`). */
export const PET_KEYS = [
  ...PET_IDS.flatMap((id) => [
    ...["s", "e", "n"].flatMap((d) => [0, 1, 2, 3].map((i) => `pet.${id}.walk.${d}.${i}`)),
    ...["s", "e", "n"].map((d) => `pet.${id}.sit.${d}`),
    `pet.${id}.sleep`,
  ]),
  "pet.shadow",
];

/** The 16 rows of a pet frame key. @param {string} key */
export function keyRows(key) {
  const [, id, anim, a, b] = key.split(".");
  if (anim === "walk") return gridRows(id, "walk", a, Number(b));
  if (anim === "sit") return gridRows(id, "sit", a, 0);
  return gridRows(id, "sleep", "e", 0);
}

/** Soft ellipse about 10 x 3 px on rows 13-15 of the cell, `#202a3a` at 30% (alpha 78). */
export const SHADOW_ROWS = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "....OOOOOOOO....",
  "...OOOOOOOOOO...",
  "....OOOOOOOO....",
];

/** The 16 x 16 frame of an export key. @param {string} key */
export function buildFrame(key) {
  const img = create(...cellOf(key));
  if (key === "pet.shadow") {
    const [r, g, b] = rgba(SHADOW_COLOUR);
    SHADOW_ROWS.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch !== ".") img.data.set([r, g, b, SHADOW_ALPHA], (y * SIZE + x) * 4);
      }),
    );
    return img;
  }
  const legend = PET_LEGENDS[key.split(".")[1]];
  keyRows(key).forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== ".") fillRect(img, x, y, 1, 1, legend[ch]);
    }),
  );
  return img;
}

/** Alpha-blends src over dst at (dx, dy). @param {import("./raster.mjs").Img} dst @param {import("./raster.mjs").Img} src @param {number} dx @param {number} dy */
function over(dst, src, dx, dy) {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const s = (y * src.w + x) * 4;
      const a = src.data[s + 3] / 255;
      if (a === 0) continue;
      const d = ((dy + y) * dst.w + dx + x) * 4;
      for (let c = 0; c < 3; c++)
        dst.data[d + c] = Math.round(src.data[s + c] * a + dst.data[d + c] * (1 - a));
      dst.data[d + 3] = 255;
    }
}

const LIGHT = "#eef1f5";
const DARK = "#202a3a";

/** The preview tile height of a pet: a 32 px map tile, or the taller cell of the Chibi boy. @param {string} id */
const tileH = (id) => Math.max(32, cellOf(`pet.${id}.walk.s.0`)[1]);

/** A 32 px wide map tile with the pet feet at the bottom centre over the pet shadow. @param {string} id @param {string} key @param {boolean} flip */
function tile(id, key, flip) {
  const T = tileH(id);
  const t = create(32, T);
  const shadow = buildFrame("pet.shadow");
  const frame = buildFrame(key);
  over(t, flip ? flipX(shadow) : shadow, 8, T - 16);
  over(t, flip ? flipX(frame) : frame, 16 - frame.w / 2, T - frame.h);
  return t;
}

/** The (key, mirrored) frames of one sheet row. @param {string} id */
function sheetFrames(id) {
  const p = `pet.${id}`;
  /** @type {[string, boolean][]} */
  const out = [];
  for (const d of ["s", "e", "n", "w"])
    for (let i = 0; i < 4; i++) out.push([`${p}.walk.${d === "w" ? "e" : d}.${i}`, d === "w"]);
  for (const d of ["s", "e", "n", "w"]) out.push([`${p}.sit.${d === "w" ? "e" : d}`, d === "w"]);
  out.push([`${p}.sleep`, false], [`${p}.sleep`, true]);
  return out;
}

/** Review sheet (D138): per pet one row at 2x and one at 1x, on a light and a dark panel. @param {readonly string[]} [ids] */
export function buildPreview(ids = PET_IDS) {
  const N = 22;
  const PW = N * 64 + 12;
  const rowH = (/** @type {string} */ id) => [2 * tileH(id) + 6, tileH(id) + 6];
  const rowY = ids.map((_, r) =>
    ids.slice(0, r).reduce((y, id) => y + rowH(id)[0] + rowH(id)[1] + 8, 10),
  );
  const PH = 10 + ids.reduce((y, id) => y + rowH(id)[0] + rowH(id)[1] + 8, 0);
  const sheet = create(PW, PH * 2);
  [
    [LIGHT, DARK],
    [DARK, LIGHT],
  ].forEach(([bg, fg], p) => {
    const oy = p * PH;
    fillRect(sheet, 0, oy, PW, PH, bg);
    const label = (/** @type {string} */ s, /** @type {number} */ x, /** @type {number} */ y) =>
      drawText(sheet, x, oy + y, s, fg);
    // The font has no space glyph: one label per group, placed at its first frame.
    [
      ["walk.s", 0],
      ["walk.e", 4],
      ["walk.n", 8],
      ["walk.w", 12],
      ["sit.sewn", 16],
      ["sleep", 20],
    ].forEach(([t, i]) => label(/** @type {string} */ (t), 6 + /** @type {number} */ (i) * 64, 2));
    ids.forEach((id, r) => {
      const y0 = rowY[r];
      const [ROW2] = rowH(id);
      label(id.replace("_", "-"), 6, y0);
      sheetFrames(id).forEach(([key, flip], i) => {
        blit(sheet, scaleNearest(tile(id, key, flip), 2), 6 + i * 64, oy + y0 + 6);
        blit(sheet, tile(id, key, flip), 6 + i * 32, oy + y0 + ROW2 + 4);
      });
    });
  });
  return sheet;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const dir = resolve(root, "assets/art/export");
  const preview = resolve(root, ".cache/sprites/pets-preview.png");
  mkdirSync(dir, { recursive: true });
  mkdirSync(dirname(preview), { recursive: true });
  for (const key of PET_KEYS) writeFileSync(resolve(dir, `${key}.png`), encodePng(buildFrame(key)));
  writeFileSync(preview, encodePng(buildPreview()));
  console.log(`sprites:pets: ${PET_KEYS.length} frames in ${dir}, ${preview}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
