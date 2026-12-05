import { LAYERS, REGISTRY, REQUIRED_FRAME_KEYS, isFrameKey } from "@/lib/sprites/registry";
import type { SpriteManifest } from "@/lib/sprites/types";

export type ManifestError = { path: string; message: string };

export type ManifestResult =
  | { ok: true; value: SpriteManifest }
  | { ok: false; errors: ManifestError[] };

const TOP_KEYS = new Set(["tile", "frames", "layers", "meta"]);
const FRAME_FIELDS = new Set([
  "x",
  "y",
  "w",
  "h",
  "anchor",
  "head",
  "tiles",
  "blocks",
  "states",
  "anim",
]);

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

function isPair(v: unknown, positive: boolean): boolean {
  return Array.isArray(v) && v.length === 2 && v.every((n) => isInt(n) && (!positive || n > 0));
}

const ANIM_FIELDS = new Set(["mode", "frames", "ms", "offset"]);

/** GAME-009 `states` / `anim` of one frame (same rules in scripts/sprites/pack.mjs selfCheck). */
function checkAmbient(
  key: string,
  f: Record<string, unknown>,
  frames: Record<string, unknown>,
  err: (path: string, message: string) => void,
) {
  const p = `frames.${key}`;
  const entry = REGISTRY[key];
  if ("states" in f || "anim" in f) {
    if (entry.variantOf !== undefined) err(p, "states/anim are not allowed on a variant key");
    else if (key.startsWith("avatar.")) err(p, "states/anim are not allowed on avatar.*");
  }
  const variant = (k: unknown): boolean =>
    typeof k === "string" && Object.hasOwn(frames, k) && REGISTRY[k]?.variantOf === key;
  if ("states" in f) {
    const st = f.states;
    if (!isObject(st)) err(`${p}.states`, "must be an object");
    else {
      for (const k of Object.keys(st)) if (k !== "on") err(`${p}.states.${k}`, "unknown field");
      if (!variant(st.on)) err(`${p}.states.on`, "must be a variant frame of this key in frames");
    }
  }
  if ("anim" in f) {
    const a = f.anim;
    if (!isObject(a)) return err(`${p}.anim`, "must be an object");
    for (const k of Object.keys(a)) if (!ANIM_FIELDS.has(k)) err(`${p}.anim.${k}`, "unknown field");
    if (a.mode !== "over" && a.mode !== "replace") err(`${p}.anim.mode`, "must be over or replace");
    const list = a.frames;
    if (!Array.isArray(list) || list.length < 2 || list.length > 8) {
      err(`${p}.anim.frames`, "must be 2 to 8 frame keys");
    } else {
      list.forEach((k, i) => {
        if (variant(k) || (a.mode === "replace" && i === 0 && k === key)) return;
        err(`${p}.anim.frames.${i}`, "must be a variant frame of this key in frames");
      });
    }
    if (!isInt(a.ms) || a.ms < 125 || a.ms > 10000 || a.ms % 125 !== 0) {
      err(`${p}.anim.ms`, "must be an integer multiple of 125 from 125 to 10000");
    }
    if ("offset" in a) {
      const o = a.offset;
      if (!isPair(o, false) || !(o as number[]).every((n) => Math.abs(n) <= 64)) {
        err(`${p}.anim.offset`, "must be a pair of integers within -64..64");
      }
    }
  }
}

/** Validates a parsed `office.json` against the key registry and the atlas size. Never throws. */
export function validateSpriteManifest(
  json: unknown,
  atlas: { w: number; h: number },
): ManifestResult {
  const errors: ManifestError[] = [];
  const err = (path: string, message: string) => errors.push({ path, message });
  if (!isObject(json)) {
    return { ok: false, errors: [{ path: "", message: "manifest must be an object" }] };
  }
  for (const k of Object.keys(json)) if (!TOP_KEYS.has(k)) err(k, "unknown top-level field");
  if (json.tile !== 32) err("tile", "must be 32");
  const layers = json.layers;
  if (!Array.isArray(layers) || layers.join(",") !== LAYERS.join(",")) {
    err("layers", `must be exactly ${LAYERS.join(", ")}`);
  }
  if ("meta" in json && !isObject(json.meta)) err("meta", "must be an object");

  const frames = json.frames;
  if (!isObject(frames)) {
    err("frames", "must be an object");
    return { ok: false, errors };
  }
  for (const key of Object.keys(frames)) if (!isFrameKey(key)) err(`frames.${key}`, "unknown key");
  for (const key of REQUIRED_FRAME_KEYS) {
    if (Object.hasOwn(frames, key)) continue;
    const dir = REGISTRY[key].dir;
    err(
      `frames.${key}`,
      dir ? `missing direction "${dir}" of ${key.slice(0, -2)}` : "missing frame",
    );
  }
  for (const [key, f] of Object.entries(frames)) {
    if (!isFrameKey(key)) continue;
    const p = `frames.${key}`;
    if (!isObject(f)) {
      err(p, "must be an object");
      continue;
    }
    for (const k of Object.keys(f)) if (!FRAME_FIELDS.has(k)) err(`${p}.${k}`, "unknown field");
    const { x, y, w, h } = f;
    if (!isInt(x) || x < 0) err(`${p}.x`, "must be an integer >= 0");
    if (!isInt(y) || y < 0) err(`${p}.y`, "must be an integer >= 0");
    if (!isInt(w) || w <= 0) err(`${p}.w`, "must be an integer > 0");
    if (!isInt(h) || h <= 0) err(`${p}.h`, "must be an integer > 0");
    if (isInt(x) && isInt(w) && x >= 0 && w > 0 && x + w > atlas.w) {
      err(p, `x+w exceeds the atlas width ${atlas.w}`);
    }
    if (isInt(y) && isInt(h) && y >= 0 && h > 0 && y + h > atlas.h) {
      err(p, `y+h exceeds the atlas height ${atlas.h}`);
    }
    if (!isPair(f.anchor, false)) err(`${p}.anchor`, "must be a pair of integers");
    if ("head" in f) {
      if (!isPair(f.head, false)) err(`${p}.head`, "must be a pair of integers");
      else if (!key.startsWith("avatar.body."))
        err(`${p}.head`, "head is only allowed on avatar.body.*");
    }
    if (!isPair(f.tiles, true)) err(`${p}.tiles`, "must be a pair of integers > 0");
    else {
      const want = REGISTRY[key].tiles ?? [1, 1];
      const got = f.tiles as number[];
      if (got[0] !== want[0] || got[1] !== want[1]) {
        err(`${p}.tiles`, `must match the registry footprint ${want[0]}x${want[1]}`);
      }
    }
    if (typeof f.blocks !== "boolean") err(`${p}.blocks`, "must be a boolean");
    checkAmbient(key, f, frames, err);
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: json as SpriteManifest };
}
