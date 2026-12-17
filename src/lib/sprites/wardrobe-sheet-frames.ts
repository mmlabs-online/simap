// Manifest frames of an uploaded wardrobe sheet (VIS-07), so the character resolver can draw the item from the sheet
// image. Pure lib. The cell geometry is the template's (wardrobe-template.ts); anchors come from the base atlas.
import type { SpriteFrame, SpriteManifest } from "./types";
import type { UploadSlot } from "./wardrobe";
import { PET_SHEET_ANCHOR, wardrobeTemplate } from "./wardrobe-template";

const DEFAULT_HEAD_ANCHOR: [number, number] = [8, 1];

/** The template cell suffixes that have at least one pixel with alpha above 0 inside their rect. */
export function presentCells(
  slot: UploadSlot,
  pixels: { width: number; height: number; data: Uint8Array | Uint8ClampedArray },
): Set<string> {
  const out = new Set<string>();
  for (const { suffix, rect } of wardrobeTemplate(slot).cells) {
    const [rx, ry, rw, rh] = rect;
    scan: for (let y = ry; y < ry + rh && y < pixels.height; y++) {
      for (let x = rx; x < rx + rw && x < pixels.width; x++) {
        if (pixels.data[(y * pixels.width + x) * 4 + 3] > 0) {
          out.add(suffix);
          break scan;
        }
      }
    }
  }
  return out;
}

const baseAnchor = (base: SpriteManifest, key: string): [number, number] | null => {
  const frames = base.frames;
  return frames && Object.hasOwn(frames, key) ? [...frames[key].anchor] : null;
};

/**
 * The frames of a sheet laid out by the template, keyed `<keyPrefix>.<suffix>`; cells not in `present` are omitted
 * (so an empty `w` falls back to the mirrored `e`). Top and outfit: the whole 32 x 32 cell with the anchor of the base
 * body frame. Pet: the whole 16 x 16 cell, feet at the bottom centre like the starter pets.
 * Headwear and face: the cell cropped at the base head anchor, so the head layers line up.
 */
export function sheetFrames(
  slot: UploadSlot,
  keyPrefix: string,
  base: SpriteManifest,
  present: ReadonlySet<string>,
): Record<string, SpriteFrame> {
  const out: Record<string, SpriteFrame> = {};
  const head = slot === "headwear" || slot === "face";
  for (const { suffix, rect } of wardrobeTemplate(slot).cells) {
    if (!present.has(suffix)) continue;
    const [rx, ry, rw, rh] = rect;
    if (slot === "pet") {
      out[`${keyPrefix}.${suffix}`] = {
        x: rx,
        y: ry,
        w: rw,
        h: rh,
        anchor: [...PET_SHEET_ANCHOR],
        tiles: [1, 1],
        blocks: false,
      };
    } else if (head) {
      const [ox, oy] = baseAnchor(base, `avatar.head.${suffix}`) ?? DEFAULT_HEAD_ANCHOR;
      out[`${keyPrefix}.${suffix}`] = {
        x: rx + ox,
        y: ry + oy,
        w: rw - ox,
        h: rh - oy,
        anchor: [ox, oy],
        tiles: [1, 1],
        blocks: false,
      };
    } else {
      out[`${keyPrefix}.${suffix}`] = {
        x: rx,
        y: ry,
        w: rw,
        h: rh,
        anchor: baseAnchor(base, `avatar.body.${suffix}`) ?? [0, 0],
        tiles: [1, 1],
        blocks: false,
      };
    }
  }
  return out;
}
