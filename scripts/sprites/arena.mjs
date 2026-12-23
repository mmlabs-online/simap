// The pet battle arena (LAY-07 *Pet arena*, SIM-262): a small raised fighting ring, 3 x 2 tiles (96 x 80, 16 px
// headroom), with a red corner on the left, a blue corner on the right and a paw print in the middle of the mat. Pixels
// are drawn by code; every colour is a style guide section 3 colour and the silhouette gets the 1 px outline `#2a3140`.
// The two fighters stand in `ARENA_FIGHTERS` (src/lib/sprites/arena.ts): posts and pads stay at the sides and the front
// rope is below their feet, so nothing has to be drawn over them.
// Run `node scripts/sprites/arena.mjs [--export] [--out <png>]`: writes a review sheet to
// .cache/sprites/arena-preview.png, and with --export the PNG to assets/art/export/arena.pet.png.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decodePng, encodePng } from "./png.mjs";
import { blit, create, fillRect, flipX, outline, scaleNearest } from "./raster.mjs";

export const ARENA_ART_KEY = "arena.pet";
export const OUTLINE = "#2a3140";

/** Canvas px of the fighter boxes; mirrors `ARENA_FIGHTERS` (footprint px, 16 px headroom lower), a test keeps them equal. */
export const FIGHTER_BOXES = [
  { x: 8, y: 13, w: 32, h: 48 },
  { x: 56, y: 13, w: 32, h: 48 },
];

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** Colours by role; all from the style guide section 3 table. */
export const C = {
  // Canvas mat: the light teal of the office chairs, shaded along the raised border.
  mat: "#4fb3ac",
  matShade: "#2f8f8a",
  matLine: "#eef1f5",
  // Wooden deck border.
  deck: "#ead9c0",
  deckShade: "#cdb995",
  // Apron (front face of the platform).
  apronLight: "#4a515d",
  apron: "#3a4250",
  apronDark: "#262b33",
  stud: "#f2c14e",
  // Red and blue corners.
  red: "#d64a52",
  redLight: "#e86a5a",
  redDark: "#a8343c",
  blue: "#5a7bd6",
  blueLight: "#7d98e3",
  blueDark: "#4462b5",
  // Steel posts and white ropes.
  post: "#bcc4ce",
  postLight: "#eef1f4",
  postDark: "#9ea7b2",
  rope: "#eef1f5",
  ropeShade: "#98a1b0",
};

const RED = { mid: C.red, light: C.redLight, dark: C.redDark };
const BLUE = { mid: C.blue, light: C.blueLight, dark: C.blueDark };

// The paw print between the two fighters: four toes over a pad, 12 x 10, inside the 16 px gap of the fighter boxes.
const PAW = [
  "...##..##...",
  "...##..##...",
  "##........##",
  "##........##",
  "....####....",
  "...######...",
  "..########..",
  "..########..",
  "...##..##...",
];

/** @typedef {{w:number,h:number,data:Uint8Array}} Img */

/** @returns {Img} */
export function drawArena() {
  const img = create(96, 80);
  // Inclusive ranges, canvas px.
  const box = (
    /** @type {number} */ x0,
    /** @type {number} */ y0,
    /** @type {number} */ x1,
    /** @type {number} */ y1,
    /** @type {string} */ hex,
  ) => fillRect(img, x0, y0, x1 - x0 + 1, y1 - y0 + 1, hex);

  // Deck border, then the mat inside it.
  box(4, 30, 91, 69, C.deck);
  box(89, 31, 91, 69, C.deckShade);
  box(5, 67, 91, 69, C.deckShade);
  box(7, 33, 88, 66, C.mat);
  box(7, 33, 88, 33, C.matShade);
  box(7, 33, 7, 66, C.matShade);

  // Centre ring (ellipse 14 x 7 around 47.5, 50) and the paw print inside it.
  for (let a = 0; a < 360; a++) {
    const t = (a * Math.PI) / 180;
    const x = Math.round(47.5 + 15 * Math.cos(t) - 0.01 * Math.sign(Math.cos(t)));
    const y = Math.round(50 + 8 * Math.sin(t));
    box(x, y, x, y, C.matLine);
  }
  PAW.forEach((row, j) =>
    [...row].forEach((c, i) => {
      if (c === "#") box(42 + i, 46 + j, 42 + i, 46 + j, C.matLine);
    }),
  );

  // Apron: the front face, with a red and a blue skirt panel and three studs.
  box(4, 70, 91, 70, C.apronLight);
  box(4, 71, 91, 77, C.apron);
  box(4, 78, 91, 78, C.apronDark);
  box(12, 72, 40, 76, C.red);
  box(12, 72, 40, 72, C.redLight);
  box(12, 76, 40, 76, C.redDark);
  box(55, 72, 83, 76, C.blue);
  box(55, 72, 83, 72, C.blueLight);
  box(55, 76, 83, 76, C.blueDark);
  for (const x of [43, 47, 51]) box(x, 73, x + 1, 74, C.stud);

  // A corner: a steel post with a gold knob, wrapped in its corner's cushion between `top` and `bottom`.
  const corner = (
    /** @type {number} */ x,
    /** @type {number} */ top,
    /** @type {number} */ bottom,
    /** @type {number} */ foot,
    p = RED,
  ) => {
    box(x + 1, top - 3, x + 3, top - 3, C.stud);
    box(x + 1, top - 2, x + 3, top - 2, C.stud);
    box(x, top - 1, x + 4, foot, C.post);
    box(x, top - 1, x, foot, C.postLight);
    box(x + 4, top - 1, x + 4, foot, C.postDark);
    box(x, top, x + 4, bottom, p.mid);
    box(x, top, x, bottom - 1, p.light);
    box(x + 4, top + 1, x + 4, bottom, p.dark);
    box(x, bottom, x + 4, bottom, p.dark);
  };
  // A rope between the two corners, with a turnbuckle at each end.
  const rope = (/** @type {number} */ y) => {
    box(7, y, 88, y, C.rope);
    box(7, y + 1, 88, y + 1, C.ropeShade);
    for (const x of [7, 86]) {
      box(x, y, x + 2, y + 2, C.apronLight);
      box(x, y, x + 2, y, C.ropeShade);
    }
  };

  // Side ropes, from the back corners to the front corners.
  for (const x of [3, 91]) {
    box(x, 34, x, 58, C.rope);
    box(x + 1, 34, x + 1, 58, C.ropeShade);
  }
  // Back ropes (the pets stand in front of them) and back corners.
  rope(19);
  rope(26);
  corner(2, 14, 31, 37, RED);
  corner(89, 14, 31, 37, BLUE);

  // Front rope (below the fighters' feet) and the front corners, which run down the apron.
  rope(65);
  corner(2, 56, 74, 78, RED);
  corner(89, 56, 74, 78, BLUE);

  outline(img, OUTLINE);
  return img;
}

/** An export frame from `assets/art/export/`. @param {string} key @returns {Img} */
const exported = (key) => decodePng(readFileSync(resolve(ROOT, `assets/art/export/${key}.png`)));

/**
 * The ring with two pets on it, placed as the dev page places them: a 32 px wide pet fills its fighter box, a 16 x 16
 * pet stands at its bottom centre, and the right one is mirrored to face left.
 * @param {string[]} pets two pet ids, or none
 */
function scene(pets) {
  const img = create(96, 80);
  blit(img, drawArena(), 0, 0);
  pets.forEach((id, i) => {
    const art = exported(`pet.${id}.walk.e.0`);
    const b = FIGHTER_BOXES[i];
    blit(img, i === 0 ? art : flipX(art), b.x + (b.w - art.w) / 2, b.y + b.h - art.h);
  });
  return img;
}

/** The empty ring, the ring with two large pets and with two small pets, at 4x and 1x on a wood floor with tile lines. */
export function previewSheet() {
  const scenes = [[], ["chibi_girl", "suit_boy"], ["cat_black", "snowman"]].map(scene);
  const pad = 8;
  const scale = 4;
  const w = pad + scenes.length * (96 * scale + pad);
  const h = 80 * scale + 80 + pad * 3;
  const sheet = create(w, h);
  fillRect(sheet, 0, 0, w, h, "#eadfca");
  scenes.forEach((img, i) => {
    for (const [z, x, y] of [
      [scale, pad + i * (96 * scale + pad), pad],
      [1, pad + i * (96 * scale + pad), pad * 2 + 80 * scale],
    ]) {
      // Tile lines of the 3 x 2 footprint, under the sprite.
      for (let t = 0; t <= 3; t++)
        fillRect(sheet, x + t * 32 * z, y + 16 * z, 1, 64 * z, "#d8c9ae");
      for (let t = 0; t <= 2; t++) fillRect(sheet, x, y + (16 + t * 32) * z, 96 * z, 1, "#d8c9ae");
      blit(sheet, scaleNearest(img, z), x, y);
    }
  });
  return sheet;
}

function main() {
  const out = process.argv.includes("--out")
    ? resolve(process.argv[process.argv.indexOf("--out") + 1])
    : resolve(ROOT, ".cache/sprites/arena-preview.png");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodePng(previewSheet()));
  console.log(`arena: preview ${out}`);
  if (process.argv.includes("--export")) {
    writeFileSync(resolve(ROOT, `assets/art/export/${ARENA_ART_KEY}.png`), encodePng(drawArena()));
    console.log(`arena: ${ARENA_ART_KEY}.png`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
