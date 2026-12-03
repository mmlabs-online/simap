// Lists the colours of a PNG with pixel counts. CLI: `pnpm sprites:palette <png> [--rect x,y,w,h] [--cell N | --row N]`.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { decodePng } from "./png.mjs";
import { crop } from "./raster.mjs";

/** The three index colours (mirrors src/lib/sprites/palette.ts; derive.test.ts guards the parity). Shared by derive. */
export const INDEX = { light: "#e6e6e6", mid: "#bdbdbd", dark: "#8f8f8f" };

/** @typedef {import("./raster.mjs").Img} Img */
/** @typedef {{ hex: string, alpha: number, count: number, tag: "light" | "mid" | "dark" | null }} Colour */

/** @param {number} n */
const h2 = (n) => n.toString(16).padStart(2, "0");

/** Distinct RGBA colours (alpha 0 skipped), most frequent first. @param {Img} img @param {[number, number, number, number]} [rect] @returns {Colour[]} */
export function listColours(img, rect) {
  const src = rect ? crop(img, ...rect) : img;
  /** @type {Map<string, Colour>} */
  const seen = new Map();
  for (let p = 0; p < src.data.length; p += 4) {
    const a = src.data[p + 3];
    if (a === 0) continue;
    const hex = `#${h2(src.data[p])}${h2(src.data[p + 1])}${h2(src.data[p + 2])}`;
    const k = hex + h2(a);
    const c = seen.get(k);
    if (c) c.count++;
    else {
      const tag = /** @type {"light" | "mid" | "dark" | undefined} */ (
        Object.entries(INDEX).find(([, v]) => v === hex)?.[0]
      );
      seen.set(k, { hex, alpha: a, count: 1, tag: tag ?? null });
    }
  }
  return [...seen.values()].sort(
    (a, b) => b.count - a.count || (a.hex + h2(a.alpha) < b.hex + h2(b.alpha) ? -1 : 1),
  );
}

/** Colours per sheet, per frame (`cell` px square) or per row band (`row` px). Empty groups are skipped. @param {Img} img @param {{ cell?: number, row?: number }} [opt] */
export function groups(img, { cell, row } = {}) {
  /** @type {{ label: string, rect: [number, number, number, number], colours: Colour[] }[]} */
  const out = [];
  /** @param {string} label @param {[number, number, number, number]} rect */
  const add = (label, rect) => {
    const colours = listColours(img, rect);
    if (colours.length > 0) out.push({ label, rect, colours });
  };
  if (cell) {
    for (let r = 0; r * cell < img.h; r++)
      for (let c = 0; c * cell < img.w; c++)
        add(`cell ${c},${r}`, [c * cell, r * cell, cell, cell]);
  } else if (row) {
    for (let r = 0; r * row < img.h; r++) add(`row ${r}`, [0, r * row, img.w, row]);
  } else add("sheet", [0, 0, img.w, img.h]);
  return out;
}

/** @param {ReturnType<typeof groups>} gs */
export function formatListing(gs) {
  return gs.flatMap((g) => [
    `# ${g.label}`,
    ...g.colours.map((c) => `${c.hex}${h2(c.alpha)}  ${c.count}${c.tag ? `  ${c.tag}` : ""}`),
  ]);
}

function main() {
  const args = process.argv.slice(2);
  /** @param {string} f */
  const flag = (f) => {
    const i = args.indexOf(f);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const file = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
  if (!file) {
    console.error("usage: sprites:palette <png> [--rect x,y,w,h] [--cell N | --row N]");
    process.exit(1);
  }
  try {
    const img = decodePng(readFileSync(resolve(file)));
    const rect = flag("--rect")?.split(",").map(Number);
    if (rect && (rect.length !== 4 || rect.some((n) => !Number.isInteger(n)))) {
      throw new Error("--rect needs x,y,w,h integers");
    }
    const view = rect ? crop(img, rect[0], rect[1], rect[2], rect[3]) : img;
    const cell = Number(flag("--cell")) || undefined;
    const row = Number(flag("--row")) || undefined;
    for (const line of formatListing(groups(view, { cell, row }))) console.log(line);
  } catch (e) {
    console.error(`sprites:palette: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
