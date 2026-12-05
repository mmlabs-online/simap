// Character template sheets (VIS-03, VIS-07): one PNG + JSON sidecar per layer kind with the 32 x 32 grid,
// head-anchor and feet guides and one labelled cell per frame. Node built-ins only.
// CLI: `pnpm sprites:template [--out <dir>]` (default .cache/sprites/templates).
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { drawText } from "./font.mjs";
import { encodePng } from "./png.mjs";
import { ROOT } from "./pack.mjs";
import { create, fillRect } from "./raster.mjs";

export const CELL = 32;
export const PAD = 4;
export const LABEL = 8;
export const PX = CELL + 2 * PAD;
export const PY = LABEL + CELL + 2 * PAD;
export const DIRS = ["s", "e", "n", "w"];
/** Head reference point of the stand pose, in cell pixels (A1); one guide for every kind. */
export const HEAD_GUIDE = [16, 8];
/** Bottom-centre of the cell (export convention). */
export const FEET = [16, 31];
export const REQUIRED = "#ff00ff";
export const OPTIONAL = "#808080";
export const GUIDE = "#00a0ff";
export const TEXT = "#202020";

const BODY_ROWS = [
  (/** @type {string} */ d) => `stand.${d}`,
  (/** @type {string} */ d) => `walk.${d}.0`,
  (/** @type {string} */ d) => `walk.${d}.1`,
  (/** @type {string} */ d) => `walk.${d}.2`,
  (/** @type {string} */ d) => `walk.${d}.3`,
  (/** @type {string} */ d) => `sit.${d}`,
  (/** @type {string} */ d) => `type.${d}.1`,
];
const KINDS = {
  shadow: null,
  body: BODY_ROWS,
  pants: BODY_ROWS,
  top: BODY_ROWS,
  outfit: BODY_ROWS,
  head: [(/** @type {string} */ d) => d, (/** @type {string} */ d) => `blink.${d}`],
  face: [(/** @type {string} */ d) => d],
  hair: [(/** @type {string} */ d) => d, (/** @type {string} */ d) => `trim.${d}`],
  headwear: [(/** @type {string} */ d) => d],
};

/** VIS-07: every frame of s, e, n is required; w and trim hair variants are optional. @param {string} suffix */
export function required(suffix) {
  if (suffix === "") return true;
  return !suffix.startsWith("trim.") && !suffix.split(".").includes("w");
}

/** @typedef {{ suffix: string, label: string, rect: [number, number, number, number], required: boolean }} TemplateCell */

/** @returns {{ kind: string, cols: number, rows: number, cells: TemplateCell[] }[]} */
export function templateKinds() {
  return Object.entries(KINDS).map(([kind, rows]) => {
    /** @type {TemplateCell[]} */
    const cells = [];
    const grid = rows ? rows.map((f) => DIRS.map(f)) : [[""]];
    grid.forEach((row, r) =>
      row.forEach((suffix, c) => {
        cells.push({
          suffix,
          label: suffix === "" ? kind : suffix,
          rect: [c * PX + PAD, r * PY + LABEL + PAD, CELL, CELL],
          required: required(suffix),
        });
      }),
    );
    return { kind, cols: grid[0].length, rows: grid.length, cells };
  });
}

/** @param {string} kind */
export function renderTemplate(kind) {
  const k = templateKinds().find((t) => t.kind === kind);
  if (!k) throw new Error(`template: unknown kind "${kind}"`);
  const img = create(k.cols * PX, k.rows * PY);
  for (const c of k.cells) {
    const [x, y] = c.rect;
    const ring = c.required ? REQUIRED : OPTIONAL;
    fillRect(img, x - 1, y - 1, CELL + 2, 1, ring);
    fillRect(img, x - 1, y + CELL, CELL + 2, 1, ring);
    fillRect(img, x - 1, y, 1, CELL, ring);
    fillRect(img, x + CELL, y, 1, CELL, ring);
    // Head guide: left and top gutter; feet guide: bottom and left gutter.
    fillRect(img, x - 3, y + HEAD_GUIDE[1], 2, 1, GUIDE);
    fillRect(img, x + HEAD_GUIDE[0], y - 3, 1, 2, GUIDE);
    fillRect(img, x + FEET[0], y + CELL + 1, 1, 2, GUIDE);
    fillRect(img, x - 3, y + FEET[1], 2, 1, GUIDE);
    drawText(img, x, y - PAD - LABEL + 1, c.label, TEXT);
  }
  const sidecar = {
    kind,
    cell: CELL,
    headGuide: HEAD_GUIDE,
    feet: FEET,
    cells: k.cells.map(({ suffix, rect, required: req }) => ({ suffix, rect, required: req })),
  };
  return { img, sidecar };
}

/** @param {{ outDir?: string }} [opts] */
export function writeTemplates({ outDir = join(ROOT, ".cache/sprites/templates") } = {}) {
  mkdirSync(outDir, { recursive: true });
  return templateKinds().map(({ kind }) => {
    const { img, sidecar } = renderTemplate(kind);
    writeFileSync(join(outDir, `${kind}.png`), encodePng(img));
    writeFileSync(join(outDir, `${kind}.json`), `${JSON.stringify(sidecar, null, 2)}\n`);
    return { kind, cells: sidecar.cells.length, path: join(outDir, `${kind}.png`) };
  });
}

export const WARDROBE_KINDS = ["top", "outfit", "headwear", "face"];

/** Wardrobe slot templates (VIS-07), committed under public/ for download. @param {{ outDir?: string }} [opts] */
export function writeWardrobeTemplates({ outDir = join(ROOT, "public/wardrobe-templates") } = {}) {
  mkdirSync(outDir, { recursive: true });
  return WARDROBE_KINDS.map((kind) => {
    const { img, sidecar } = renderTemplate(kind);
    writeFileSync(join(outDir, `${kind}.png`), encodePng(img));
    writeFileSync(join(outDir, `${kind}.json`), `${JSON.stringify(sidecar, null, 2)}\n`);
    return { kind, cells: sidecar.cells.length, path: join(outDir, `${kind}.png`) };
  });
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--wardrobe")) {
    for (const w of writeWardrobeTemplates())
      console.log(`sprites:template:wardrobe: ${w.kind} (${w.cells} cells) -> ${w.path}`);
    return;
  }
  const i = args.indexOf("--out");
  if (i >= 0 && !args[i + 1]) {
    console.error("sprites:template: --out needs a directory");
    process.exit(1);
  }
  const outDir = i >= 0 ? resolve(args[i + 1]) : undefined;
  for (const w of writeTemplates({ outDir }))
    console.log(`sprites:template: ${w.kind} (${w.cells} cells) -> ${w.path}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
