// Recolours the map frames of the atlas to the style guide section 3 palette with assets/art/recolour-map.json.
// CLI: `pnpm sprites:recolour [--before <png>] [--before-manifest <json>] [--suggest | --check]`.
//   (default)  reads the BEFORE atlas (default .cache/sprites/recolour-before/office.png/json, taken from git), writes
//              public/sprites/office.png + office.json (version only changes) and .cache/sprites/recolour-before-after.png.
//   --suggest  writes a draft table to .cache/sprites/recolour-suggest.json (never to assets/).
//   --check    lists the off-palette colours of the committed atlas per key; exit 1 if there are any.
// Why in place: the Imersa sheets are not redistributable and not in the repo, so the committed atlas is the only copy of
// those frames; see style guide section 8b, Recolour.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { ROOT } from "./pack.mjs";
import { decodePng, encodePng } from "./png.mjs";
import {
  RECOLOUR_SOURCES,
  beforeAfterSheet,
  offPalette,
  recolourImg,
  suggestTable,
  tableFor,
} from "./recolour.mjs";
import { crop } from "./raster.mjs";

const CACHE = join(ROOT, ".cache/sprites");
const ATLAS = join(ROOT, "public/sprites/office.png");
const MANIFEST = join(ROOT, "public/sprites/office.json");

/** @param {string} p */
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

/** @param {string} p @param {Uint8Array | string} data */
function write(p, data) {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
}

/** The sprite-map keys of the recoloured sources: key -> source. */
function targets() {
  const map = readJson(join(ROOT, "assets/art/sprite-map.json"));
  /** @type {Record<string, string>} */
  const out = {};
  for (const [key, s] of Object.entries(map.sprites)) {
    if (RECOLOUR_SOURCES.includes(/** @type {any} */ (s).source))
      out[key] = /** @type {any} */ (s).source;
  }
  return out;
}

/** @param {string} f @param {string[]} args */
const flag = (f, args) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

function main() {
  const args = process.argv.slice(2);
  const keys = targets();
  const beforePng = resolve(flag("--before", args) ?? join(CACHE, "recolour-before/office.png"));
  const beforeJson = resolve(
    flag("--before-manifest", args) ?? join(CACHE, "recolour-before/office.json"),
  );

  if (args.includes("--check")) {
    const atlas = decodePng(readFileSync(ATLAS));
    const manifest = readJson(MANIFEST);
    let bad = 0;
    for (const key of Object.keys(keys)) {
      const f = manifest.frames[key];
      const off = offPalette(atlas, [f.x, f.y, f.w, f.h]);
      for (const c of off) console.log(`${key}: ${c.hex} x${c.count}`);
      bad += off.length;
    }
    let partial = 0;
    for (const key of Object.keys(keys)) {
      const f = manifest.frames[key];
      const img = crop(atlas, f.x, f.y, f.w, f.h);
      for (let p = 3; p < img.data.length; p += 4)
        if (img.data[p] > 0 && img.data[p] < 255) partial++;
    }
    console.log(
      `${bad} off-palette colours (${Object.keys(keys).length} frames; ${partial} partial-alpha pixels, kept)`,
    );
    process.exit(bad > 0 ? 1 : 0);
  }

  const before = decodePng(readFileSync(beforePng));
  const manifest = readJson(beforeJson);

  if (args.includes("--suggest")) {
    /** @type {Record<string, Set<string>>} */
    const found = {};
    for (const [key, source] of Object.entries(keys)) {
      const f = manifest.frames[key];
      for (const c of offPalette(before, [f.x, f.y, f.w, f.h]))
        (found[source] ??= new Set()).add(c.hex);
    }
    /** @type {Record<string, unknown>} */
    const out = {
      _doc: "Draft by sprites:recolour --suggest (OKLab-nearest). Curate by role before use.",
    };
    for (const [source, set] of Object.entries(found)) out[source] = suggestTable([...set].sort());
    write(join(CACHE, "recolour-suggest.json"), `${JSON.stringify(out, null, 2)}\n`);
    console.log(
      `sprites:recolour: wrote .cache/sprites/recolour-suggest.json (${Object.values(found)
        .map((s) => s.size)
        .join(" + ")} colours)`,
    );
    return;
  }

  const committed = readJson(MANIFEST);
  if (!isDeepStrictEqual(manifest.frames, committed.frames)) {
    throw new Error(
      "the before manifest frames differ from public/sprites/office.json; take the before atlas from the base branch",
    );
  }
  for (const key of Object.keys(keys)) {
    if (manifest.meta?.sources?.[key] !== "map")
      throw new Error(`"${key}" is not a map frame in the before manifest`);
  }
  const table = readJson(join(ROOT, "assets/art/recolour-map.json"));
  const after = { w: before.w, h: before.h, data: new Uint8Array(before.data) };
  const errors = [];
  for (const [key, source] of Object.entries(keys)) {
    const f = manifest.frames[key];
    const t = tableFor(table, source, key);
    if (!t) continue;
    const r = recolourImg(crop(before, f.x, f.y, f.w, f.h), t);
    if (r.unmapped.length > 0) errors.push(`${key}: unmapped ${r.unmapped.join(" ")}`);
    for (let j = 0; j < f.h; j++) {
      const o = ((f.y + j) * after.w + f.x) * 4;
      after.data.set(r.img.data.subarray(j * f.w * 4, (j + 1) * f.w * 4), o);
    }
  }
  if (errors.length > 0) {
    for (const e of errors) console.error(`error: ${e}`);
    process.exit(1);
  }
  const png = encodePng(after);
  const next = {
    ...manifest,
    meta: {
      ...manifest.meta,
      version: createHash("sha256").update(png).digest("hex").slice(0, 12),
    },
  };
  write(ATLAS, png);
  write(MANIFEST, `${JSON.stringify(next, null, 2)}\n`);
  write(
    join(CACHE, "recolour-before-after.png"),
    encodePng(beforeAfterSheet(before, after, manifest, Object.keys(keys))),
  );
  console.log(
    `sprites:recolour: recoloured ${Object.keys(keys).length} frames; wrote .cache/sprites/recolour-before-after.png`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main();
  } catch (e) {
    console.error(`sprites:recolour: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
