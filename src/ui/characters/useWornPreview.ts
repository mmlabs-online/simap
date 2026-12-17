"use client";

import { useEffect, useMemo, useState } from "react";
import type { CharacterLook } from "@/lib/sprites/character";
import { DRAFT_SHEET_ID, itemKeyPrefix, uploadedItemKey } from "@/lib/sprites/wardrobe";
import { sheetLayer, withSheets } from "../roomlayout/frame-source";
import { loadImage, type Atlas } from "../roomlayout/loadAtlas";
import { petSheetGrid, wornGrid, type PetSheetGrid } from "../portal/pixel-look-preview";
import { lookWithItem } from "./characters-state";
import { draftPreview, type UploadForm } from "./wardrobe-upload";

export type WornState = "none" | "unchecked" | "loading" | "failed" | "unavailable" | "ready";
export type WornPreview = {
  state: WornState;
  /** The office atlas with the draft sheet merged in; null until the draft image has loaded. */
  atlas: Atlas | null;
  grid: ReturnType<typeof wornGrid>;
  /** A pet draft: the frames of its own sheet instead of the sample character grid. */
  pet: PetSheetGrid | null;
  /** Headwear with no hair mode chosen yet is shown with full hair. */
  hairDefaulted: boolean;
};

type Loaded = { url: string; image: HTMLImageElement | null };

/**
 * The picked sheet worn by the sample character in every pose and direction (VIS-07). The grid is built only from
 * the merged atlas, so it never shows the plain shirt while the sheet loads. The URL belongs to `useItemUpload`.
 */
export function useWornPreview(
  atlas: Atlas | null,
  atlasFailed: boolean,
  sample: CharacterLook | null,
  form: UploadForm | null,
): WornPreview {
  const draft = useMemo(() => (form ? draftPreview(form) : null), [form]);
  const url = draft?.url ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    void loadImage({ createImage: () => new Image(), signal: controller.signal }, url).then(
      (image) => {
        if (!controller.signal.aborted) setLoaded({ url, image });
      },
    );
    return () => controller.abort();
  }, [url]);

  const image = loaded && loaded.url === url ? loaded.image : undefined;
  const merged = useMemo(() => {
    if (!draft || !atlas || !image) return null;
    const layer = sheetLayer(
      atlas.manifest,
      { slot: draft.item.slot, key: uploadedItemKey(DRAFT_SHEET_ID, 0) },
      draft.present,
      image,
    );
    return withSheets(atlas, [layer]);
  }, [draft, atlas, image]);
  const isPet = draft?.item.slot === "pet";
  const grid = useMemo(
    () =>
      merged && sample && draft && !isPet
        ? wornGrid(merged.manifest, lookWithItem(sample, draft.item))
        : null,
    [merged, sample, draft, isPet],
  );
  const pet = useMemo(
    () =>
      merged && isPet
        ? petSheetGrid(
            merged.manifest,
            itemKeyPrefix({ id: uploadedItemKey(DRAFT_SHEET_ID, 0), slot: "pet" }),
          )
        : null,
    [merged, isPet],
  );

  const hairDefaulted = draft?.hairDefaulted ?? false;
  const none = (state: WornState): WornPreview => ({
    state,
    atlas: null,
    grid: null,
    pet: null,
    hairDefaulted,
  });
  if (!form || form.file.kind !== "ready") return none("none");
  if (!draft) return none("unchecked");
  if (atlasFailed || (atlas && !sample && !isPet)) return none("unavailable");
  if (!atlas || image === undefined) return none("loading");
  if (!merged || image === null || !(isPet ? pet : grid)) return none("failed");
  return { state: "ready", atlas: merged, grid, pet, hairDefaulted };
}
