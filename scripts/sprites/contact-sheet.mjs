// Contact sheet: every sample look in every direction and pose, composited from the packed atlas with the same
// resolve rules as the app (src/lib/sprites/character.ts), for art review. Node built-ins only.
// CLI: `pnpm sprites:contact [--atlas <png>] [--manifest <json>] [--out <png>] [--looks <prefix,...>] [--scale <1..8>]` (default .cache/sprites/contact.png, scale 4).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { drawText, textWidth } from "./font.mjs";
import { ROOT } from "./pack.mjs";
import { decodePng, encodePng } from "./png.mjs";
import { blit, create, crop, fillRect, flipX, scaleNearest } from "./raster.mjs";

/** @typedef {import("./raster.mjs").Img} Img */
/** @typedef {{ x: number, y: number, w: number, h: number }} Frame */

const CELL = 32;
const HEADROOM = 16;
const BACKGROUND = "#dcdcdc";
const TEXT = "#202020";
const DIRS = ["s", "e", "n", "w"];
const LABEL_CHARS = 24;

/** Pose columns of the sheet (VIS-02 P1 set). */
export const CONTACT_POSES = [
  { label: "stand", anim: "stand", frame: 0 },
  { label: "walk.0", anim: "walk", frame: 0 },
  { label: "walk.1", anim: "walk", frame: 1 },
  { label: "walk.2", anim: "walk", frame: 2 },
  { label: "walk.3", anim: "walk", frame: 3 },
  { label: "sit", anim: "sit", frame: 0 },
  { label: "type.1", anim: "type", frame: 1 },
  { label: "blink", anim: "sit", frame: 0, blink: true },
  { label: "wave.0", anim: "wave", frame: 0 },
  { label: "wave.1", anim: "wave", frame: 1 },
  { label: "sitwave.0", anim: "sitwave", frame: 0 },
  { label: "sitwave.1", anim: "sitwave", frame: 1 },
];

// Sample colours only (style guide section 5 ramps); the app's palettes are not read here.
const SKINS = ["#f1c9a5", "#d9a066", "#a86b45", "#6b4226"];
const HAIRS = ["#2b1b12", "#7a4a21", "#c9a227", "#9a9a9a", "#b5382b"];
const TOPS = ["#3d6fb6", "#c0392b", "#2e8b57", "#8e5bb5"];

/**
 * Composites ops into one 32 x 48 cell (16 px headroom) scaled by `scale`.
 * @param {Img} atlas @param {{ frames: Record<string, any> }} manifest
 * @param {{ key: string, dx: number, dy: number, flip: boolean, tint: string | null }[]} ops
 * @param {{ scale?: number, remap?: (data: Uint8Array, hex: string) => void }} [opt]
 */
export function composite(atlas, manifest, ops, { scale = 4, remap } = {}) {
  const cell = create(CELL, CELL + HEADROOM);
  for (const op of ops) {
    const f = Object.hasOwn(manifest.frames, op.key) ? manifest.frames[op.key] : null;
    if (!f) continue;
    let img = crop(atlas, f.x, f.y, f.w, f.h);
    if (op.tint && remap) remap(img.data, op.tint);
    if (op.flip) img = flipX(img);
    blit(cell, img, op.dx, op.dy + HEADROOM);
  }
  return scaleNearest(cell, scale);
}

/**
 * Draws the `frame` ops of a draw list (room pixels) onto a canvas `bounds.w x bounds.h` at `x - bounds.x`,
 * `y - bounds.y`, scaled; other op types are skipped (review aid for seated figures, GAME-006).
 * @param {Img} atlas @param {{ frames: Record<string, any> }} manifest
 * @param {{ type: string, key?: string, x: number, y: number, flip?: boolean, tint?: string | null }[]} ops
 * @param {{ x: number, y: number, w: number, h: number }} bounds
 * @param {{ scale?: number, remap?: (data: Uint8Array, hex: string) => void }} [opt]
 */
export function renderOps(atlas, manifest, ops, bounds, { scale = 1, remap } = {}) {
  const canvas = create(bounds.w, bounds.h);
  fillRect(canvas, 0, 0, bounds.w, bounds.h, BACKGROUND);
  for (const op of ops) {
    if (op.type !== "frame" || !op.key) continue;
    const f = Object.hasOwn(manifest.frames, op.key) ? manifest.frames[op.key] : null;
    if (!f) continue;
    let img = crop(atlas, f.x, f.y, f.w, f.h);
    if (op.tint && remap) remap(img.data, op.tint);
    if (op.flip) img = flipX(img);
    blit(canvas, img, op.x - bounds.x, op.y - bounds.y);
  }
  return scaleNearest(canvas, scale);
}

/**
 * Sample looks of a manifest: one per hair style, plus one per top / face / headwear item, worn on the first look.
 * Every top and face item gets a second look `<name>-b` on another skin, hair and shirt colour. A headwear item takes its
 * hair mode from `items` (default `full`); a hat whose mode is not `full` also gets `hat-<id>-h<style>` on every other style.
 * @param {{ frames: Record<string, unknown> }} manifest
 * @param {{ id: string, slot: string, hairMode?: "full" | "trim" | "hidden" }[]} [items] bundled item metadata
 */
export function sampleLooks(manifest, items = []) {
  const keys = Object.keys(manifest.frames);
  /** @param {string} prefix */
  const ids = (prefix) => [
    ...new Set(
      keys.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length).split(".")[0]),
    ),
  ];
  const styles = ids("avatar.hair.")
    .map(Number)
    .filter((n) => Number.isInteger(n))
    .sort((a, b) => a - b);
  // Base pants only: an outfit's own trousers (`avatar.pants.<id>`, GAME-057) belong to its look below.
  const tops = ids("avatar.top.");
  const hasPants = ids("avatar.pants.").some((id) => !tops.includes(id));
  /** @param {number} n */
  const base = (n) => ({
    skin: SKINS[n % SKINS.length],
    hair: HAIRS[n % HAIRS.length],
    style: styles[n] ?? 1,
    top: { item: /** @type {string | null} */ (null), colour: TOPS[n % TOPS.length] },
    pants: hasPants ? { item: /** @type {string | null} */ (null), colour: "#33415c" } : null,
    face: /** @type {string | null} */ (null),
    headwear: /** @type {{ item: string, hairMode: "full" | "trim" | "hidden" } | null} */ (null),
    hand: /** @type {string | null} */ (null),
  });
  const looks = (styles.length > 0 ? styles : [1]).map((s, n) => ({
    name: `hair${s}`,
    look: base(n),
  }));
  for (const id of tops) {
    const ownPants = keys.some((k) => k.startsWith(`avatar.pants.${id}.`));
    const look = base(0);
    look.top.item = id;
    if (ownPants) look.pants = { item: id, colour: "#33415c" };
    looks.push({ name: `top-${id}`, look });
    const other = base(1);
    other.top.item = id;
    if (ownPants) other.pants = { item: id, colour: "#ede3cf" };
    looks.push({ name: `top-${id}-b`, look: other });
  }
  for (const id of ids("avatar.face.")) {
    looks.push({ name: `face-${id}`, look: { ...base(0), face: id } });
    looks.push({ name: `face-${id}-b`, look: { ...base(1), face: id } });
  }
  for (const id of ids("avatar.headwear.")) {
    const hairMode = items.find((i) => i.slot === "headwear" && i.id === id)?.hairMode ?? "full";
    const headwear = { item: id, hairMode };
    looks.push({ name: `hat-${id}`, look: { ...base(0), headwear } });
    if (hairMode !== "full")
      styles.slice(1).forEach((s, i) => {
        looks.push({ name: `hat-${id}-h${s}`, look: { ...base(i + 1), headwear } });
      });
  }
  return looks;
}

/** @param {string} s */
const clean = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, "-")
    .slice(0, LABEL_CHARS);

/** @param {Img} img @param {number} x @param {number} y @param {string} s */
function label(img, x, y, s) {
  const t = create(textWidth(s), 5);
  drawText(t, 0, 0, s, TEXT);
  blit(img, scaleNearest(t, 2), x, y);
}

/**
 * Renders the sheet: rows = look x direction, columns = CONTACT_POSES.
 * `looks` (name prefixes) keeps only the matching looks; `items` is passed to `sampleLooks`.
 * @param {{ atlas: Img, manifest: any, resolve: (look: any, pose: any, manifest: any) => { ops: any[] }, walkKeyFrame: (m: any, dir: string, frame: number) => number, remap?: (data: Uint8Array, hex: string) => void, scale?: number, items?: { id: string, slot: string, hairMode?: "full" | "trim" | "hidden" }[], looks?: string[] }} o
 */
export function contactSheet({
  atlas,
  manifest,
  resolve: resolveLook,
  walkKeyFrame,
  remap,
  scale = 4,
  items = [],
  looks: only,
}) {
  const looks = sampleLooks(manifest, items).filter(
    (l) => !only || only.some((p) => l.name.startsWith(p)),
  );
  const cw = CELL * scale;
  const ch = (CELL + HEADROOM) * scale;
  const left = textWidth("x".repeat(LABEL_CHARS)) * 2 + 4;
  const top = 16;
  const sheet = create(left + CONTACT_POSES.length * cw, top + looks.length * DIRS.length * ch);
  fillRect(sheet, 0, 0, sheet.w, sheet.h, BACKGROUND);
  CONTACT_POSES.forEach((p, c) => label(sheet, left + c * cw + 2, 3, clean(p.label)));
  looks.forEach(({ name, look }, li) =>
    DIRS.forEach((dir, di) => {
      const y = top + (li * DIRS.length + di) * ch;
      label(sheet, 2, y + 3, clean(`${name}.${dir}`));
      CONTACT_POSES.forEach((p, c) => {
        const frame = p.anim === "walk" ? walkKeyFrame(manifest, dir, p.frame) : p.frame;
        const pose = { anim: p.anim, dir, frame, ...(p.blink ? { blink: true } : {}) };
        const { ops } = resolveLook(look, pose, manifest);
        blit(sheet, composite(atlas, manifest, ops, { scale, remap }), left + c * cw, y);
      });
    }),
  );
  return sheet;
}

async function main() {
  const args = process.argv.slice(2);
  /** @param {string} f @param {string} d */
  const flag = (f, d) => {
    const i = args.indexOf(f);
    return i < 0 ? d : args[i + 1] ? resolve(args[i + 1]) : "";
  };
  const atlasPath = flag("--atlas", join(ROOT, "public/sprites/office.png"));
  const manifestPath = flag("--manifest", join(ROOT, "public/sprites/office.json"));
  const out = flag("--out", join(ROOT, ".cache/sprites/contact.png"));
  const only = args.includes("--looks") ? (args[args.indexOf("--looks") + 1] ?? "") : "";
  const scale = args.includes("--scale") ? Number(args[args.indexOf("--scale") + 1]) : 4;
  if (!Number.isInteger(scale) || scale < 1 || scale > 8) {
    console.error("sprites:contact: --scale must be an integer 1..8");
    process.exit(1);
  }
  if (!atlasPath || !manifestPath || !out) {
    console.error("sprites:contact: --atlas, --manifest and --out need a path");
    process.exit(1);
  }
  // Computed specifiers: tsc must not resolve .ts files from this .mjs; Node strips the types at run time.
  const dir = new URL("../../src/lib/sprites/", import.meta.url);
  const characterUrl = new URL("character.ts", dir).href;
  const paletteUrl = new URL("palette.ts", dir).href;
  const wardrobeUrl = new URL("wardrobe.ts", dir).href;
  const character = await import(characterUrl);
  const palette = await import(paletteUrl);
  const wardrobe = await import(wardrobeUrl);
  const remap = (/** @type {Uint8Array} */ data, /** @type {string} */ hex) => {
    const ramp = palette.rampFor(hex);
    if (ramp) palette.remapRgba(data, palette.INDEX_COLOURS, ramp);
  };
  const sheet = contactSheet({
    atlas: decodePng(readFileSync(atlasPath)),
    manifest: JSON.parse(readFileSync(manifestPath, "utf8")),
    resolve: character.resolveCharacter,
    walkKeyFrame: character.walkKeyFrame,
    remap,
    scale,
    items: wardrobe.BUNDLED_ITEMS,
    looks: only ? only.split(",").filter(Boolean) : undefined,
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, encodePng(sheet));
  console.log(`sprites:contact: ${sheet.w}x${sheet.h} -> ${out}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => {
    console.error(`sprites:contact: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
