import { uploadedItemKey } from "@/lib/sprites/wardrobe";
import type { WornRef } from "@/lib/sprites/worn-sheets";
import type { Atlas } from "./loadAtlas";
import { sheetLayer, withSheets, type SheetLayer } from "./frame-source";
import type { ReadySheet } from "./wardrobe-sheets";

/** `base` with the layers of the refs whose sheets are ready; loading, failed and unknown ones add nothing. */
export function wornLayers(
  base: Atlas,
  refs: readonly WornRef[],
  get: (id: string, version: number) => ReadySheet | "loading" | "failed" | null,
): Atlas {
  const layers: SheetLayer[] = [];
  for (const r of refs) {
    const s = get(r.id, r.version);
    if (s === null || typeof s === "string") continue;
    layers.push(
      sheetLayer(
        base.manifest,
        { slot: r.slot, key: uploadedItemKey(r.id, r.version) },
        s.present,
        s.image,
      ),
    );
  }
  return withSheets(base, layers);
}
