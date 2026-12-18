// Tết falling-blossom art (SIM-256, SHL-07, D138, D231): original vector images drawn by code, no third-party art, no
// AI generator, no text. Three 64 x 64 sprites: a yellow five-petal mai blossom, a pink five-petal đào blossom with
// notched petals, and one loose pink petal. Every point stays within 30 units of the centre (32, 32), so a turned piece
// never leaves its box. Run `node scripts/seasons/tet-blossoms.mjs` to write public/seasons/tet/{mai,dao,petal}.svg.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** Colours per sprite (style guide §3, "Effect (seasonal): Tết blossoms"). */
export const PALETTE = {
  mai: { fill: "#f7c61c", stroke: "#c98a00", centre: "#c4561a", dot: "#c98a00" },
  dao: { fill: "#f6a5bd", stroke: "#d4577d", centre: "#b03060", dot: "#b03060" },
  petal: { fill: "#f6a5bd", stroke: "#d4577d" },
};
export const SPRITES = ["mai", "dao", "petal"];

const C = 32;
const r2 = (n) => Math.round(n * 100) / 100;
const pt = (p) => `${r2(p[0])} ${r2(p[1])}`;

/** Petal outlines as moveto + cubic segments: [start, [c1, c2, end], ...] in viewBox units, pointing up from (32, 32). */
const OUTLINES = {
  mai: [
    [32, 32],
    [
      [22, 27],
      [21, 8],
      [32, 8],
    ],
    [
      [43, 8],
      [42, 27],
      [32, 32],
    ],
  ],
  dao: [
    [32, 32],
    [
      [21, 27],
      [19, 9],
      [27, 7],
    ],
    [
      [30, 6.5],
      [31, 9],
      [32, 11],
    ],
    [
      [33, 9],
      [34, 6.5],
      [37, 7],
    ],
    [
      [45, 9],
      [43, 27],
      [32, 32],
    ],
  ],
  petal: [
    [25, 21],
    [
      [19, 30],
      [23, 46],
      [36, 51],
    ],
    [
      [47, 46],
      [49, 33],
      [41, 24],
    ],
    [
      [37, 18],
      [28, 16],
      [25, 21],
    ],
  ],
};

const pathD = (kind) => {
  const [start, ...segs] = OUTLINES[kind];
  return `M${pt(start)}${segs.map((s) => `C${s.map(pt).join(" ")}`).join("")}Z`;
};

const dots = (kind) =>
  kind === "petal"
    ? []
    : [0, 1, 2, 3, 4].map((k) => {
        const a = (k * 72 * Math.PI) / 180;
        return [C + 9 * Math.sin(a), C - 9 * Math.cos(a)];
      });

/** Every point of the sprite (path points incl. bezier control points, dots, centre disc), turned copies included by symmetry. */
export function geometry(kind) {
  const [start, ...segs] = OUTLINES[kind];
  const pts = [start, ...segs.flat()];
  if (kind !== "petal") pts.push(...dots(kind), [C + 5, C], [C - 5, C], [C, C + 5], [C, C - 5]);
  return pts;
}

/** @param {"mai" | "dao" | "petal"} kind */
export function svg(kind) {
  const c = PALETTE[kind];
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">`;
  if (kind === "petal") {
    return `${head}<path d="${pathD(kind)}" fill="${c.fill}" stroke="${c.stroke}" stroke-width="4" stroke-linejoin="round"/></svg>\n`;
  }
  const uses = [0, 1, 2, 3, 4]
    .map((k) => `<use href="#p" transform="rotate(${k * 72} ${C} ${C})"/>`)
    .join("");
  const dotEls = dots(kind)
    .map((d) => `<circle cx="${r2(d[0])}" cy="${r2(d[1])}" r="1.6" fill="${c.dot}"/>`)
    .join("");
  return (
    `${head}<defs><path id="p" d="${pathD(kind)}"/></defs>` +
    `<g fill="${c.fill}" stroke="${c.stroke}" stroke-width="4" stroke-linejoin="round">${uses}</g>` +
    `<circle cx="${C}" cy="${C}" r="5" fill="${c.centre}"/>${dotEls}</svg>\n`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = join(ROOT, "public/seasons/tet");
  mkdirSync(dir, { recursive: true });
  for (const k of SPRITES) writeFileSync(join(dir, `${k}.svg`), svg(k));
}
