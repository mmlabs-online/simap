"use client";

import { useEffect, useRef } from "react";
import { itemImageId } from "@/lib/sprites/item-art";
import type { LayoutItem } from "@/lib/sprites/layout";
import { FramePreview } from "../mapItems/FramePreview";
import { libraryFrameKey } from "../mapItems/map-item-art";
import type { CatalogImages } from "./catalog-images";
import type { Atlas } from "./loadAtlas";

const SWATCH = 24;

function ImageSwatch({ source }: { source: CanvasImageSource }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, SWATCH, SWATCH);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, 0, 0, SWATCH, SWATCH);
  }, [source]);
  return (
    <canvas
      ref={ref}
      width={SWATCH}
      height={SWATCH}
      aria-hidden="true"
      style={{ imageRendering: "pixelated", width: SWATCH, height: SWATCH }}
    />
  );
}

/** One catalog item's small picture: its custom image, else its atlas frame, else an empty slot. */
export function ItemSwatch({
  item,
  atlas,
  catalogImages,
  label,
  override,
}: {
  item: LayoutItem;
  atlas: Atlas | null;
  catalogImages?: CatalogImages;
  label: string;
  /** A seat set's own image for this swatch (SIM-111.3); used when it is decoded, else the item's picture. */
  override?: { id: string; version: number } | null;
}) {
  const art = item.art.s;
  const setCustom = override
    ? (catalogImages?.source(override.id, override.version) ?? null)
    : null;
  const custom =
    setCustom ??
    (art.hasImage
      ? (catalogImages?.source(itemImageId(item.builtinKey, "s"), art.imageVersion) ?? null)
      : null);
  const frame = custom || art.hasImage ? null : (art.sprite ?? libraryFrameKey(item, "s"));
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center"
      style={{ width: SWATCH, height: SWATCH }}
    >
      {custom ? (
        <ImageSwatch source={custom} />
      ) : atlas && frame ? (
        <FramePreview atlas={atlas} frameKey={frame} box={SWATCH} label={label} />
      ) : null}
    </span>
  );
}
