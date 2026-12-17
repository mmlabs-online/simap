import { isUploadSlot, type UploadSlot, type WardrobeItemDto } from "@/lib/wardrobe/types";
import { canPreviewItem } from "./characters-state";

/** What the sheet store is asked to load for the selected item (pets included); null for builtin items and items that cannot be previewed. */
export function sheetTarget(
  item: WardrobeItemDto | null,
  generations: ReadonlyMap<string, number>,
): { id: string; version: number; slot: UploadSlot } | null {
  if (!item || item.builtinKey !== null || !canPreviewItem(item)) return null;
  if (!isUploadSlot(item.slot)) return null;
  return { id: item.id, version: generations.get(item.id) ?? 0, slot: item.slot };
}

/** A copy of `map` with the generation of `id` one higher (a replaced sheet is a new version). */
export function bumpGeneration(map: ReadonlyMap<string, number>, id: string): Map<string, number> {
  const next = new Map(map);
  next.set(id, (map.get(id) ?? 0) + 1);
  return next;
}

/** The preview state of a store entry: null when there is nothing to wait for (no uploaded item selected). */
export function sheetStatus(
  entry: { image: unknown; present: unknown } | "loading" | "failed" | null,
): "loading" | "failed" | "ready" | null {
  if (entry === null) return null;
  if (entry === "loading" || entry === "failed") return entry;
  return "ready";
}
