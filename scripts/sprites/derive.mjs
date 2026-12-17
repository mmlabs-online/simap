// Derive step (VIS-03): cuts cells out of source sheets, masks them, maps their colours to the index colours and
// writes a derived sheet (assets/art/derived/) or one export PNG (assets/art/export/). Node built-ins only.
// Steps: clear, keepRects, keepColours, dropColours, map, shift, paint (pixel grid: `.` keeps, `-` clears, a palette
// letter writes its colour; GAME-006), mirror (flips the whole cell horizontally, value `true`; BUG-043). Derive files: assets/art/derive/*.json (format in docs/art/style-guide.md section 8b). CLI: `pnpm sprites:derive [file...]`.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, normalize, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { INDEX } from "./palette.mjs";
import { ROOT, exportAnchor, loadRegistry } from "./pack.mjs";
import { decodePng, encodePng } from "./png.mjs";
import { blit, clearRect, create, crop, flipX } from "./raster.mjs";

export { INDEX };

/** @typedef {import("./raster.mjs").Img} Img */
/** @typedef {[number, number, number, number]} Rect */

const HEX = /^#[0-9a-fA-F]{6}$/;
const STEPS = [
  "clear",
  "keepRects",
  "keepColours",
  "dropColours",
  "map",
  "shift",
  "paint",
  "mirror",
];

/** @param {unknown} r @returns {r is Rect} */
const isRect = (r) =>
  Array.isArray(r) && r.length === 4 && r.every(Number.isInteger) && r[2] > 0 && r[3] > 0;
/** @param {Rect} r @param {number} w @param {number} h */
const inside = (r, w, h) => r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= w && r[1] + r[3] <= h;
/** @param {string} hex @returns {[number, number, number]} */
const rgb = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
/** @param {Img} img @param {number} p */
const key = (img, p) => (img.data[p] << 16) | (img.data[p + 1] << 8) | img.data[p + 2];
/** @param {string} hex */
const num = (hex) => parseInt(hex.slice(1), 16);
/** @param {number} n */
const hexOf = (n) => `#${n.toString(16).padStart(6, "0")}`;

/**
 * Draws a pixel grid: `.` keeps the pixel, `-` clears it, any other char writes its palette colour (alpha 255).
 * @param {Img} img @param {any} v @param {number} cellIndex
 */
function paint(img, v, cellIndex) {
  const { at, rows, palette } = v ?? {};
  if (!Array.isArray(at) || at.length !== 2 || !at.every(Number.isInteger))
    throw new Error(`paint: bad "at" ${JSON.stringify(at)}`);
  if (
    !Array.isArray(rows) ||
    rows.length === 0 ||
    !rows.every((r) => typeof r === "string" && r.length === rows[0].length) ||
    rows[0].length === 0
  )
    throw new Error("paint: rows must be a non-empty list of equal-length strings");
  if (!palette || typeof palette !== "object" || Array.isArray(palette))
    throw new Error("paint: needs a palette object");
  /** @type {Map<string, [number, number, number]>} */
  const colours = new Map();
  for (const [ch, to] of Object.entries(palette)) {
    const hex =
      typeof to === "string" && to in INDEX ? INDEX[/** @type {keyof typeof INDEX} */ (to)] : to;
    if ([...ch].length !== 1 || ch === "." || ch === "-")
      throw new Error(`paint: bad palette key "${ch}"`);
    if (typeof hex !== "string" || !HEX.test(hex))
      throw new Error(`paint: bad palette value for "${ch}": ${JSON.stringify(to)}`);
    colours.set(ch, rgb(hex));
  }
  const w = rows[0].length;
  if (!inside([at[0], at[1], w, rows.length], img.w, img.h))
    throw new Error(`paint: grid ${w}x${rows.length} at ${at} is outside the cell`);
  rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      const p = ((at[1] + y) * img.w + at[0] + x) * 4;
      if (ch === ".") continue;
      if (ch === "-") img.data.fill(0, p, p + 4);
      else {
        const c = colours.get(ch);
        if (!c) throw new Error(`paint: unknown letter "${ch}" at row ${y}, column ${x}`);
        img.data.set([...c, 255], p);
      }
    }
  });
}

/**
 * Applies one step to a cell image (cell-local coordinates). Throws on a bad step.
 * @param {Img} img @param {any} step @param {number} cellIndex
 */
export function applyStep(img, step, cellIndex) {
  const names = Object.keys(step ?? {}).filter((k) => k !== "strict");
  if (names.length !== 1 || !STEPS.includes(names[0])) {
    throw new Error(`unknown step ${JSON.stringify(step)}`);
  }
  const [name] = names;
  const v = step[name];
  if (name === "clear") {
    if (!isRect(v) || !inside(v, img.w, img.h))
      throw new Error(`clear: bad rect ${JSON.stringify(v)}`);
    clearRect(img, ...v);
  } else if (name === "keepRects") {
    if (!Array.isArray(v) || !v.every((r) => isRect(r) && inside(r, img.w, img.h)))
      throw new Error(`keepRects: bad rect list ${JSON.stringify(v)}`);
    const src = { w: img.w, h: img.h, data: img.data.slice() };
    img.data.fill(0);
    for (const r of v) blit(img, crop(src, ...r), r[0], r[1]);
  } else if (name === "mirror") {
    if (v !== true) throw new Error(`mirror: value must be true, got ${JSON.stringify(v)}`);
    img.data.set(flipX(img).data);
  } else if (name === "keepColours" || name === "dropColours") {
    if (!Array.isArray(v) || !v.every((h) => typeof h === "string" && HEX.test(h)))
      throw new Error(`${name}: needs a list of #rrggbb`);
    const set = new Set(v.map((h) => num(h)));
    for (let p = 0; p < img.data.length; p += 4) {
      if (img.data[p + 3] === 0) continue;
      if (set.has(key(img, p)) === (name === "dropColours")) img.data.fill(0, p, p + 4);
    }
  } else if (name === "map") {
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("map: needs an object");
    /** @type {Map<number, [number, number, number]>} */
    const table = new Map();
    for (const [from, to] of Object.entries(v)) {
      const target =
        typeof to === "string" && to in INDEX ? INDEX[/** @type {keyof typeof INDEX} */ (to)] : to;
      if (!HEX.test(from) || typeof target !== "string" || !HEX.test(target))
        throw new Error(`map: bad entry "${from}": ${JSON.stringify(to)}`);
      table.set(num(from), rgb(target));
    }
    const missing = new Set();
    for (let p = 0; p < img.data.length; p += 4) {
      if (img.data[p + 3] === 0) continue;
      const to = table.get(key(img, p));
      if (to) img.data.set(to, p);
      else missing.add(key(img, p));
    }
    if (step.strict === true && missing.size > 0) {
      throw new Error(
        `cell ${cellIndex}: unmapped colours ${[...missing]
          .sort((a, b) => a - b)
          .map((n) => hexOf(n))
          .join(", ")}`,
      );
    }
  } else if (name === "paint") {
    paint(img, v, cellIndex);
  } else {
    const { rect, dx, dy } = v ?? {};
    if (
      !isRect(rect) ||
      !inside(rect, img.w, img.h) ||
      !Number.isInteger(dx) ||
      !Number.isInteger(dy)
    )
      throw new Error(`shift: bad ${JSON.stringify(v)}`);
    if (!inside([rect[0] + dx, rect[1] + dy, rect[2], rect[3]], img.w, img.h))
      throw new Error(`shift: target outside the cell ${JSON.stringify(v)}`);
    const piece = crop(img, ...rect);
    clearRect(img, ...rect);
    blit(img, piece, rect[0] + dx, rect[1] + dy);
  }
}

/** @param {Rect} a @param {Rect} b */
const overlap = (a, b) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/**
 * Renders one derive spec in memory. Never throws; errors are returned.
 * @param {any} spec @param {{ root: string, name: string, sheets?: Map<string, Img> }} ctx
 * @returns {{ errors: string[], path?: string, png?: Uint8Array }}
 */
export function deriveFile(spec, { root, name, sheets = new Map() }) {
  /** @type {string[]} */
  const errors = [];
  const fail = (/** @type {string} */ m) => errors.push(`${name}: ${m}`);
  const out = spec?.out;
  const cells = spec?.cells;
  if (!out || typeof out !== "object" || !Array.isArray(cells) || cells.length === 0) {
    return { errors: [`${name}: needs "out" and a non-empty "cells" list`] };
  }
  const isExport = typeof out.export === "string";
  /** @type {string} */
  let path = "";
  if (isExport) {
    if (cells.length !== 1 || cells[0].at !== undefined)
      fail('export needs exactly one cell without "at"');
    const registry = loadRegistry(root);
    const map = join(root, "assets/art/sprite-map.json");
    const mapped = existsSync(map) ? (JSON.parse(readFileSync(map, "utf8")).sprites ?? {}) : {};
    if (!registry[out.export]) fail(`export: unknown registry key "${out.export}"`);
    else if (out.export in mapped) fail(`export: "${out.export}" is a sprite-map key`);
    path = `assets/art/export/${out.export}.png`;
  } else {
    const sheet = typeof out.sheet === "string" ? normalize(out.sheet).split(sep).join("/") : "";
    if (!sheet.startsWith("assets/art/derived/") || !sheet.endsWith(".png"))
      fail(`out.sheet must be a .png under assets/art/derived/`);
    const size = out.size;
    if (
      !Array.isArray(size) ||
      size.length !== 2 ||
      !size.every((n) => Number.isInteger(n) && n > 0)
    )
      fail("out.size must be [w, h] integers");
    path = sheet;
  }

  /** @type {{ at: [number, number], img: Img }[]} */
  const placed = [];
  cells.forEach((cell, i) => {
    const where = `cell ${i}`;
    const src = typeof cell?.src === "string" ? resolve(root, cell.src) : "";
    if (!src || !(src === root || src.startsWith(root + sep))) return fail(`${where}: bad src`);
    if (!existsSync(src)) return fail(`${where}: missing source file ${cell.src}`);
    if (!isRect(cell.rect)) return fail(`${where}: bad rect ${JSON.stringify(cell.rect)}`);
    if (
      !isExport &&
      !(Array.isArray(cell.at) && cell.at.length === 2 && cell.at.every(Number.isInteger))
    )
      return fail(`${where}: bad "at"`);
    try {
      let sheet = sheets.get(src);
      if (!sheet) sheets.set(src, (sheet = decodePng(readFileSync(src))));
      if (!inside(cell.rect, sheet.w, sheet.h)) return fail(`${where}: rect outside the source`);
      const img = crop(sheet, ...cell.rect);
      for (const step of cell.steps ?? []) applyStep(img, step, i);
      placed.push({ at: isExport ? [0, 0] : cell.at, img });
    } catch (e) {
      fail(`${where}: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  if (errors.length > 0) return { errors };

  if (isExport) {
    const { img } = placed[0];
    const r = exportAnchor(loadRegistry(root)[out.export], img.w, img.h);
    if ("error" in r) return { errors: [`${name}: ${r.error}`] };
    return { errors, path, png: encodePng(img) };
  }
  const [w, h] = out.size;
  /** @type {Rect[]} */
  const rects = placed.map((c) => [c.at[0], c.at[1], c.img.w, c.img.h]);
  rects.forEach((r, i) => {
    if (!inside(r, w, h)) fail(`cell ${i}: outside out.size`);
    for (let j = 0; j < i; j++) if (overlap(r, rects[j])) fail(`cell ${i} overlaps cell ${j}`);
  });
  if (errors.length > 0) return { errors };
  const sheet = create(w, h);
  for (const c of placed) blit(sheet, c.img, c.at[0], c.at[1]);
  return { errors, path, png: encodePng(sheet) };
}

/**
 * Renders every derive file in memory; writes the outputs only when none has an error.
 * @param {{ root?: string, files?: string[] }} [opts]
 */
export function runDerive({ root = ROOT, files } = {}) {
  const dir = join(root, "assets/art/derive");
  const list =
    files ??
    (existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => f.endsWith(".json"))
          .sort()
      : []
    ).map((f) => join(dir, f));
  /** @type {string[]} */
  const errors = [];
  /** @type {{ path: string, png: Uint8Array }[]} */
  const outputs = [];
  const sheets = new Map();
  for (const f of list) {
    const name = f.startsWith(root) ? f.slice(root.length + 1) : f;
    let spec;
    try {
      spec = JSON.parse(readFileSync(resolve(root, f), "utf8"));
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    const r = deriveFile(spec, { root, name, sheets });
    errors.push(...r.errors);
    if (r.path && r.png) outputs.push({ path: r.path, png: r.png });
  }
  if (errors.length > 0) return { ok: /** @type {const} */ (false), errors, written: [] };
  for (const o of outputs) {
    mkdirSync(dirname(join(root, o.path)), { recursive: true });
    writeFileSync(join(root, o.path), o.png);
  }
  return { ok: /** @type {const} */ (true), errors, written: outputs.map((o) => o.path) };
}

function main() {
  const files = process.argv.slice(2);
  const r = runDerive({ files: files.length > 0 ? files : undefined });
  if (!r.ok) {
    for (const e of r.errors) console.error(`error: ${e}`);
    process.exit(1);
  }
  console.log(`sprites:derive: ${r.written.length} file(s)`);
  for (const p of r.written) console.log(`  ${p}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
