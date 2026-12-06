import type { SpriteFrame, SpriteManifest } from "@/lib/sprites/types";
import { itemKeyPrefix, type WardrobeSlot } from "@/lib/sprites/wardrobe";
import { sheetFrames } from "@/lib/sprites/wardrobe-sheet-frames";
import type { Atlas } from "./loadAtlas";

/** The frame of `key` and the image it is cut from: an own `atlas.sources` entry, else the atlas image. */
export function frameSource(
  atlas: Atlas,
  key: string,
): { frame: SpriteFrame; image: CanvasImageSource } | null {
  const frames = atlas.manifest.frames;
  if (!Object.hasOwn(frames, key)) return null;
  return { frame: frames[key], image: atlas.sources?.get(key) ?? atlas.image };
}

export type SheetLayer = { frames: Record<string, SpriteFrame>; image: CanvasImageSource };

/** `base` with the layers' frames added and each of their keys mapped to its image. No layers: `base` itself. */
export function withSheets(base: Atlas, layers: readonly SheetLayer[]): Atlas {
  if (layers.length === 0) return base;
  const frames = { ...base.manifest.frames };
  const sources = new Map(base.sources);
  for (const layer of layers) {
    for (const key of Object.keys(layer.frames)) {
      frames[key] = layer.frames[key];
      sources.set(key, layer.image);
    }
  }
  return { manifest: { ...base.manifest, frames }, image: base.image, sources };
}

/** The layer of an uploaded item whose sheet `image` has finished loading (frames and image exist together). */
export function sheetLayer(
  base: SpriteManifest,
  item: { slot: WardrobeSlot; key: string },
  present: ReadonlySet<string>,
  image: CanvasImageSource,
): SheetLayer {
  const prefix = itemKeyPrefix({ id: item.key, slot: item.slot });
  return { frames: sheetFrames(item.slot, prefix, base, present), image };
}
