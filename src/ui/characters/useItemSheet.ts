"use client";

import { useEffect, useMemo } from "react";
import { uploadedItemKey } from "@/lib/sprites/wardrobe";
import type { WardrobeItemDto } from "@/lib/wardrobe/types";
import { sheetLayer, type SheetLayer } from "../roomlayout/frame-source";
import type { Atlas } from "../roomlayout/loadAtlas";
import { useWardrobeSheets } from "../roomlayout/useWardrobeSheets";
import type { createWardrobeSheets } from "../roomlayout/wardrobe-sheets";
import { sheetStatus, sheetTarget } from "./item-sheet-state";

type Store = Pick<ReturnType<typeof createWardrobeSheets>, "want" | "get">;
export type ItemSheet = {
  status: "loading" | "failed" | "ready" | null;
  layer: SheetLayer | null;
};

/** Asks the store for the selected item's sheet; builtin items and no selection request nothing. */
export function requestItemSheet(
  store: Store,
  item: WardrobeItemDto | null,
  generations: ReadonlyMap<string, number>,
): void {
  const target = sheetTarget(item, generations);
  if (target) store.want([target]);
}

/** The state of the selected item's sheet; `layer` only when it is ready and the atlas is loaded. */
export function readItemSheet(
  store: Pick<Store, "get"> | null,
  atlas: Atlas | null,
  item: WardrobeItemDto | null,
  generations: ReadonlyMap<string, number>,
): ItemSheet {
  const target = sheetTarget(item, generations);
  if (!target) return { status: null, layer: null };
  const entry = store?.get(target.id, target.version) ?? "loading";
  const status = sheetStatus(entry);
  if (typeof entry === "string" || !atlas) return { status, layer: null };
  const key = uploadedItemKey(target.id, target.version);
  return {
    status,
    layer: sheetLayer(atlas.manifest, { slot: target.slot, key }, entry.present, entry.image),
  };
}

/** The sheet of the selected item, fetched only when it is an uploaded one (never a sheet per list row). */
export function useItemSheet(
  atlas: Atlas | null,
  item: WardrobeItemDto | null,
  generations: ReadonlyMap<string, number>,
): ItemSheet {
  const { store, version } = useWardrobeSheets();
  useEffect(() => {
    if (store) requestItemSheet(store, item, generations);
  }, [store, item, generations]);
  // `version` changes whenever a sheet settles, so the store is read again.
  return useMemo(
    () => readItemSheet(store, atlas, item, generations),
    [store, version, atlas, item, generations],
  );
}
