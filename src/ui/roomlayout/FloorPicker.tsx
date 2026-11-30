"use client";

import { useEffect, useRef } from "react";
import type { CurrentFloor } from "@/lib/layout-editor/draft";
import { itemImageId } from "@/lib/sprites/item-art";
import type { LayoutItem } from "@/lib/sprites/layout";
import { roomlayoutCopy } from "../copy/roomlayout";
import { FramePreview } from "../mapItems/FramePreview";
import { libraryFrameKey } from "../mapItems/map-item-art";
import type { CatalogImages } from "./catalog-images";
import type { Atlas } from "./loadAtlas";

const c = roomlayoutCopy.editor.floor;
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

function Swatch({
  item,
  atlas,
  catalogImages,
}: {
  item: LayoutItem;
  atlas: Atlas | null;
  catalogImages?: CatalogImages;
}) {
  const art = item.art.s;
  const custom = art.hasImage
    ? (catalogImages?.source(itemImageId(item.builtinKey, "s"), art.imageVersion) ?? null)
    : null;
  const frame = art.hasImage ? null : (art.sprite ?? libraryFrameKey(item, "s"));
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center"
      style={{ width: SWATCH, height: SWATCH }}
    >
      {custom ? (
        <ImageSwatch source={custom} />
      ) : atlas && frame ? (
        <FramePreview
          atlas={atlas}
          frameKey={frame}
          box={SWATCH}
          label={c.swatchLabel(item.name)}
        />
      ) : null}
    </span>
  );
}

/** One floor for the whole room: a radio per catalog floor, with "Mixed" or "None" when none matches. */
export function FloorPicker({
  options,
  current,
  disabled,
  atlas,
  catalogImages,
  onPick,
}: {
  options: readonly LayoutItem[];
  current: CurrentFloor;
  disabled: boolean;
  atlas: Atlas | null;
  catalogImages?: CatalogImages;
  onPick: (sprite: string) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1 text-label font-normal text-text-primary">
      <legend className="mb-1 text-body font-semibold">{c.heading}</legend>
      {current.kind !== "single" && (
        <p role="status">{current.kind === "mixed" ? c.mixed : c.none}</p>
      )}
      {options.map((o) => (
        <label key={o.builtinKey} className="flex min-h-control items-center gap-2">
          <input
            type="radio"
            name="room-floor"
            value={o.builtinKey}
            checked={current.kind === "single" && current.sprite === o.builtinKey}
            disabled={disabled}
            onChange={() => onPick(o.builtinKey)}
          />
          <Swatch item={o} atlas={atlas} catalogImages={catalogImages} />
          <span>{o.name}</span>
        </label>
      ))}
    </fieldset>
  );
}
