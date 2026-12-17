// Sprite atlas packer core (SIM-024). Priority per key: assets/art/export/<key>.png > sprite map > placeholder.
// Writes <outDir>/office.png + office.json. Node built-ins only. CLI: scripts/sprites-pack.mjs.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePng, encodePng } from "./png.mjs";
import { drawPlaceholder } from "./placeholders.mjs";
import { blit, create, crop, scaleNearest } from "./raster.mjs";
import { recolourImg, tableFor } from "./recolour.mjs";

/** @typedef {import("./raster.mjs").Img} Img */
/** @typedef {{ group: string, dir: string | null, layer: string, tiles: [number, number] | null, blocks: boolean, shadow: boolean, optional?: boolean, headroom?: number, artOf?: string, variantOf?: string, states?: { on: string }, anim?: { mode: string, frames: string[], ms: number, offset?: [number, number] } }} Entry */
/** @typedef {{ key: string, source: "export" | "map" | "placeholder", img: Img, anchor: [number, number], head?: [number, number] }} Resolved */

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, "../..");
export const ATLAS_WIDTH = 1024;
const TILE = 32;
const HEADROOM = 16;

/** sha256 (hex) of the RGBA pixels of one atlas frame. @param {Img} img @param {{ x: number, y: number, w: number, h: number }} frame */
export function frameDigest(img, frame) {
  return createHash("sha256")
    .update(crop(img, frame.x, frame.y, frame.w, frame.h).data)
    .digest("hex");
}

/** @param {string} p */
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

export function loadRegistry(root = ROOT) {
  return /** @type {Record<string, Entry>} */ (readJson(join(root, "src/lib/sprites/keys.json")));
}

/** Manifest anchor from a sprite-map anchor: -(anchor * scale); no anchor means [0, 0]. @param {number[] | undefined} anchor @param {number} scale @returns {[number, number]} */
export function mapAnchor(anchor, scale) {
  return anchor ? [0 - anchor[0] * scale, 0 - anchor[1] * scale] : [0, 0];
}

/** Anchor of an export canvas (style guide section 8), or an error message. @param {Entry} entry @param {number} w @param {number} h @returns {{ anchor: [number, number] } | { error: string }} */
export function exportAnchor(entry, w, h) {
  if (!entry.tiles) {
    if (w > TILE || h > TILE)
      return { error: `sub-tile canvas ${w}x${h} must be at most ${TILE}x${TILE}` };
    return { anchor: [Math.floor((TILE - w) / 2), TILE - h] };
  }
  const ew = entry.tiles[0] * TILE;
  const eh = entry.tiles[1] * TILE;
  if (entry.headroom !== undefined) {
    if (w !== ew || h !== eh + entry.headroom)
      return { error: `canvas ${w}x${h} must be ${ew}x${eh + entry.headroom}` };
    return { anchor: [0, 0 - entry.headroom] };
  }
  if (w !== ew || (h !== eh && h !== eh + HEADROOM)) {
    return { error: `canvas ${w}x${h} must be ${ew}x${eh} or ${ew}x${eh + HEADROOM}` };
  }
  return { anchor: [0, 0 - (h - eh)] };
}

/**
 * Resolves every registry key to pixels. Missing sheets warn; malformed input is an error.
 * With `keep` (a decoded old atlas), a map frame whose sheet file is missing is cropped from it byte for byte.
 * @param {{ root: string, registry: Record<string, Entry>, useMap: boolean, keep?: { img: Img, manifest: any } }} opts
 */
export function resolveSources({ root, registry, useMap, keep }) {
  /** @type {Resolved[]} */
  const items = [];
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];
  const keys = Object.keys(registry).sort();

  /** @type {Map<string, { img: Img, anchor: [number, number] }>} */
  const exported = new Map();
  const dir = join(root, "assets/art/export");
  for (const name of existsSync(dir) ? readdirSync(dir).sort() : []) {
    if (!name.endsWith(".png")) continue;
    const key = name.slice(0, -4);
    if (!registry[key]) {
      errors.push(`export/${name}: unknown key "${key}"`);
      continue;
    }
    try {
      const img = decodePng(readFileSync(join(dir, name)));
      const r = exportAnchor(registry[key], img.w, img.h);
      if ("error" in r) errors.push(`export/${name}: ${r.error}`);
      else exported.set(key, { img, anchor: r.anchor });
    } catch (e) {
      errors.push(`export/${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const mapPath = join(root, "assets/art/sprite-map.json");
  const map = useMap && existsSync(mapPath) ? readJson(mapPath) : null;
  const recolourPath = join(root, "assets/art/recolour-map.json");
  const recolour = map && existsSync(recolourPath) ? readJson(recolourPath) : null;
  /** @type {Map<string, Img | null>} */
  const sheets = new Map();
  /** @type {Set<string>} */
  const missing = new Set();
  /** @type {string[]} */
  const kept = [];
  /** @param {any} m @param {string} key */
  const sheetOf = (m, key) => {
    const file = m.sources?.[m.sprites[key].source]?.files?.[m.sprites[key].sheet];
    if (!file) {
      errors.push(`sprite map "${key}": unknown source or sheet`);
      return null;
    }
    if (!sheets.has(file)) {
      const path = join(root, file);
      if (!existsSync(path)) {
        missing.add(file);
        sheets.set(file, null);
      } else {
        try {
          sheets.set(file, decodePng(readFileSync(path)));
        } catch (e) {
          errors.push(`${file}: ${e instanceof Error ? e.message : String(e)}`);
          sheets.set(file, null);
        }
      }
    }
    return sheets.get(file) ?? null;
  };
  for (const key of Object.keys(map?.sprites ?? {})) {
    const entry = registry[key];
    if (!entry) {
      errors.push(`sprite map: unknown key "${key}"`);
      continue;
    }
    const want = (entry.tiles ?? [1, 1]).join("x");
    if (map.sprites[key].tiles.join("x") !== want) {
      errors.push(`sprite map "${key}": tiles ${map.sprites[key].tiles.join("x")} must be ${want}`);
    }
  }

  for (const key of keys) {
    const ex = exported.get(key);
    if (ex) {
      items.push({ key, source: "export", ...ex });
      continue;
    }
    const m = map?.sprites?.[key];
    const sheet = m ? sheetOf(map, key) : null;
    const old = keep?.manifest.frames?.[key];
    if (m && !sheet && keep && keep.manifest.meta?.sources?.[key] === "map" && old) {
      if (old.x < 0 || old.y < 0 || old.x + old.w > keep.img.w || old.y + old.h > keep.img.h) {
        errors.push(`keep-atlas "${key}": frame outside the kept office.png`);
        continue;
      }
      kept.push(key);
      items.push({
        key,
        source: "map",
        img: crop(keep.img, old.x, old.y, old.w, old.h),
        anchor: old.anchor,
        head: old.head,
      });
      continue;
    }
    if (m && sheet) {
      const [x, y, w, h] = m.rect;
      let img = scaleNearest(crop(sheet, x, y, w, h), m.scale);
      const t = recolour ? tableFor(recolour, m.source, key) : null;
      if (t) {
        const r = recolourImg(img, t);
        if (r.unmapped.length > 0)
          errors.push(`recolour "${key}": unmapped ${r.unmapped.join(" ")}`);
        img = r.img;
      }
      items.push({
        key,
        source: "map",
        img,
        anchor: mapAnchor(m.anchor, m.scale),
        head: m.head ? [m.head[0] * m.scale, m.head[1] * m.scale] : undefined,
      });
      continue;
    }
    if (registry[key].variantOf || registry[key].artOf) continue; // a variant without art is left out, never a placeholder (GAME-009)
    items.push({ key, source: "placeholder", ...drawPlaceholder(key, registry[key]) });
  }
  const lost = [...missing].filter((f) => !kept.some((k) => keptFrom(map, k) === f));
  if (kept.length > 0)
    warnings.push(
      `kept ${kept.length} map frames from the old atlas; missing sheets: ${[...missing].join(", ")}`,
    );
  for (const f of lost) warnings.push(`source sheet missing, using placeholders: ${f}`);
  return { items, errors, warnings };
}

/** @param {any} m @param {string} key */
const keptFrom = (m, key) => m.sources?.[m.sprites[key].source]?.files?.[m.sprites[key].sheet];

/** Shelf packing: tallest first, then key; fixed width, 1 px gap between frames. @param {{ key: string, w: number, h: number }[]} frames */
export function shelfPack(frames, width = ATLAS_WIDTH) {
  const sorted = [...frames].sort((a, b) => b.h - a.h || (a.key < b.key ? -1 : 1));
  /** @type {Record<string, { x: number, y: number }>} */
  const pos = {};
  let x = 0;
  let y = 0;
  let rowH = 0;
  for (const f of sorted) {
    if (x > 0 && x + f.w > width) {
      y += rowH + 1;
      x = 0;
      rowH = 0;
    }
    pos[f.key] = { x, y };
    x += f.w + 1;
    rowH = Math.max(rowH, f.h);
  }
  return { pos, w: width, h: y + rowH };
}

/** `states` / `anim` of a base entry, only when every frame it names has map/export art (else the key draws as today). @param {string} key @param {Entry} e @param {Set<string>} real */
function ambientOf(key, e, real) {
  /** @type {Record<string, unknown>} */
  const out = {};
  if (e.states && real.has(e.states.on)) out.states = e.states;
  if (e.anim && e.anim.frames.every((k) => k === key || real.has(k))) out.anim = e.anim;
  return out;
}

/** @param {Resolved[]} items @param {Record<string, Entry>} registry @param {ReturnType<typeof shelfPack>} layout @param {string} version */
export function buildManifest(items, registry, layout, version) {
  /** @type {Record<string, unknown>} */
  const frames = {};
  /** @type {Record<string, string>} */
  const sources = {};
  const real = new Set(items.filter((i) => i.source !== "placeholder").map((i) => i.key));
  for (const it of [...items].sort((a, b) => (a.key < b.key ? -1 : 1))) {
    const { x, y } = layout.pos[it.key];
    const e = registry[it.key];
    frames[it.key] = {
      x,
      y,
      w: it.img.w,
      h: it.img.h,
      anchor: it.anchor,
      ...(it.head ? { head: it.head } : {}),
      tiles: e.tiles ?? [1, 1],
      blocks: e.blocks,
      ...ambientOf(it.key, e, real),
    };
    sources[it.key] = it.source;
  }
  return {
    tile: 32,
    frames,
    layers: ["floor", "wall", "shadow", "furniture", "avatar", "overlay"],
    meta: { generator: "scripts/sprites-pack.mjs", version, sources },
  };
}

/** GAME-009 states/anim rules, mirroring checkAmbient in the TS validator. @param {string} key @param {any} fr @param {Record<string, any>} frames @param {Record<string, Entry>} registry @param {string[]} errors */
function ambientErrors(key, fr, frames, registry, errors) {
  const isInt = Number.isInteger;
  const variant = (/** @type {any} */ k) =>
    typeof k === "string" && Object.hasOwn(frames, k) && registry[k]?.variantOf === key;
  if (("states" in fr || "anim" in fr) && (registry[key].variantOf || key.startsWith("avatar."))) {
    errors.push(`frame ${key}: states/anim not allowed on a variant or avatar key`);
  }
  if ("states" in fr) {
    const ok = fr.states && typeof fr.states === "object" && Object.keys(fr.states).join() === "on";
    if (!ok || !variant(fr.states.on))
      errors.push(`frame ${key}: states.on must be a variant frame of this key`);
  }
  if ("anim" in fr) {
    const a = fr.anim;
    if (!a || typeof a !== "object")
      return void errors.push(`frame ${key}: anim must be an object`);
    for (const k of Object.keys(a))
      if (!["mode", "frames", "ms", "offset"].includes(k))
        errors.push(`frame ${key}: unknown anim field ${k}`);
    if (a.mode !== "over" && a.mode !== "replace") errors.push(`frame ${key}: anim.mode`);
    if (!Array.isArray(a.frames) || a.frames.length < 2 || a.frames.length > 8)
      errors.push(`frame ${key}: anim.frames must be 2 to 8 keys`);
    else
      a.frames.forEach((/** @type {any} */ k, /** @type {number} */ i) => {
        if (!variant(k) && !(a.mode === "replace" && i === 0 && k === key))
          errors.push(`frame ${key}: anim frame ${i} must be a variant of this key`);
      });
    if (!isInt(a.ms) || a.ms < 125 || a.ms > 10000 || a.ms % 125 !== 0)
      errors.push(`frame ${key}: anim.ms must be a multiple of 125 from 125 to 10000`);
    if ("offset" in a) {
      const o = a.offset;
      if (!Array.isArray(o) || o.length !== 2 || !o.every((n) => isInt(n) && Math.abs(n) <= 64))
        errors.push(`frame ${key}: anim.offset must be an integer pair within -64..64`);
    }
  }
}

/** Same bounds and key rules as the TS validator (src/lib/validate/sprite-manifest.ts), without importing TS. @param {any} manifest @param {Record<string, Entry>} registry @param {{w:number,h:number}} atlas */
export function selfCheck(manifest, registry, atlas) {
  const errors = [];
  for (const [key, entry] of Object.entries(registry))
    if (!entry.optional && !entry.artOf && !manifest.frames[key])
      errors.push(`missing frame ${key}`);
  for (const [key, f] of Object.entries(manifest.frames)) {
    const fr = /** @type {any} */ (f);
    if (!registry[key]) errors.push(`unknown frame ${key}`);
    if (fr.x < 0 || fr.y < 0 || fr.x + fr.w > atlas.w || fr.y + fr.h > atlas.h)
      errors.push(`frame ${key} outside the atlas`);
    if (fr.head !== undefined) {
      const ok = Array.isArray(fr.head) && fr.head.length === 2 && fr.head.every(Number.isInteger);
      if (!ok) errors.push(`frame ${key} head must be a pair of integers`);
      else if (!key.startsWith("avatar.body."))
        errors.push(`frame ${key} head only on avatar.body.*`);
    }
    if (registry[key]) ambientErrors(key, fr, manifest.frames, registry, errors);
  }
  return errors;
}

/** @param {string} outDir @param {Record<string, string>} sources @param {boolean} useMap @param {boolean} force */
function guard(outDir, sources, useMap, force) {
  const path = join(outDir, "office.json");
  if (force || !existsSync(path)) return [];
  let old;
  try {
    old = readJson(path).meta?.sources;
  } catch {
    return [];
  }
  const lost = Object.keys(old ?? {}).filter(
    (k) => sources[k] === "placeholder" && (old[k] === "export" || (old[k] === "map" && useMap)),
  );
  return lost.length === 0
    ? []
    : [
        `refusing to overwrite ${path}: ${lost.length} export/map sprites would become placeholders (use --force)`,
      ];
}

/**
 * `keepAtlas`: a directory with office.png + office.json; map frames whose source sheet is missing are taken from it.
 * @param {{ root?: string, outDir?: string, keepAtlas?: string, useMap?: boolean, force?: boolean, registry?: Record<string, Entry>, log?: (line: string) => void }} [opts]
 */
export function pack({
  root = ROOT,
  outDir,
  keepAtlas,
  useMap = true,
  force = false,
  registry,
  log = () => {},
} = {}) {
  const out = outDir ?? join(root, "public/sprites");
  const reg = registry ?? loadRegistry();
  /** @type {{ img: Img, manifest: any } | undefined} */
  let keep;
  if (keepAtlas) {
    const png = join(keepAtlas, "office.png");
    const json = join(keepAtlas, "office.json");
    if (!existsSync(png) || !existsSync(json))
      return {
        ok: false,
        errors: [`keep-atlas: office.png and office.json needed in ${keepAtlas}`],
        warnings: [],
        sources: {},
      };
    keep = { img: decodePng(readFileSync(png)), manifest: readJson(json) };
  }
  const { items, errors, warnings } = resolveSources({ root, registry: reg, useMap, keep });
  for (const w of warnings) log(`warning: ${w}`);
  /** @type {Record<string, string>} */
  const sources = Object.fromEntries(items.map((i) => [i.key, i.source]));
  if (errors.length > 0) return { ok: false, errors, warnings, sources };

  const layout = shelfPack(items.map((i) => ({ key: i.key, w: i.img.w, h: i.img.h })));
  const atlas = create(layout.w, layout.h);
  for (const it of items) blit(atlas, it.img, layout.pos[it.key].x, layout.pos[it.key].y);
  const png = encodePng(atlas);
  const version = createHash("sha256").update(png).digest("hex").slice(0, 12);
  const manifest = buildManifest(items, reg, layout, version);

  const bad = [...selfCheck(manifest, reg, atlas), ...guard(out, sources, useMap, force)];
  if (bad.length > 0) return { ok: false, errors: bad, warnings, sources };
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "office.png"), png);
  writeFileSync(join(out, "office.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return { ok: true, errors: [], warnings, sources };
}
