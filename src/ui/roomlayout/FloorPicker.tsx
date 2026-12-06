"use client";

import type { CurrentFloor } from "@/lib/layout-editor/draft";
import type { LayoutItem } from "@/lib/sprites/layout";
import { roomlayoutCopy } from "../copy/roomlayout";
import type { CatalogImages } from "./catalog-images";
import { ItemSwatch } from "./ItemSwatch";
import type { Atlas } from "./loadAtlas";

const c = roomlayoutCopy.editor.floor;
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
      <div className="flex max-h-64 flex-col gap-1 overflow-auto rounded-md border border-divider">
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
            <ItemSwatch
              item={o}
              atlas={atlas}
              catalogImages={catalogImages}
              label={c.swatchLabel(o.name)}
            />
            <span>{o.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
