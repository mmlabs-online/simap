"use client";

import { useMemo, useRef, useState } from "react";
import { parseWhole } from "@/lib/layout-editor/place-tool";
import { paletteEntryKey, seatSetSwatch, type PaletteEntry } from "@/lib/layout-editor/palette";
import { filterPalette, paletteSearchKey } from "@/lib/layout-editor/palette-filter";
import { Button } from "../Button";
import type { LayoutItem } from "@/lib/sprites/layout";
import type { SeatSetArtDto } from "@/lib/seat-sets/types";
import { roomlayoutCopy } from "../copy/roomlayout";
import type { CatalogImages } from "./catalog-images";
import { ItemSwatch } from "./ItemSwatch";
import type { Atlas } from "./loadAtlas";

const copy = roomlayoutCopy.editor;
const c = copy.palette;

export const inputClass =
  "w-16 min-h-control rounded-lg border border-border-strong bg-surface px-2 text-label font-normal text-text-primary";

type PaletteProps = {
  groups: { group: string; entries: PaletteEntry[] }[];
  /** `paletteEntryKey` of the armed entry: a fixture's sprite or `seat:<id>`; null for no entry. */
  armed: string | null;
  disabled: boolean;
  status: "loading" | "ready" | "error";
  onRetry: () => void;
  onArm: (entry: PaletteEntry) => void;
  /** Starting search text (tests render a filtered state with it). */
  initialQuery?: string;
  /** Art for the seat set previews; without an atlas the preview slots stay empty. */
  atlas?: Atlas | null;
  catalogImages?: CatalogImages;
  /** Catalog rows by key (the editor's art items) the previews draw. */
  previewItems?: readonly LayoutItem[];
  /** Art of the seat sets by set id: a set's own image shows in its swatch (SIM-111.3). */
  setArt?: Readonly<Record<string, SeatSetArtDto>>;
};

/** A seat set's small picture: its desk and/or its chair, from the item art. */
function SeatPreview({
  entry,
  atlas,
  catalogImages,
  items,
  setArt,
}: {
  entry: PaletteEntry;
  atlas: Atlas | null;
  catalogImages?: CatalogImages;
  items: readonly LayoutItem[];
  setArt: Readonly<Record<string, SeatSetArtDto>>;
}) {
  const set = entry.set!;
  const keys = [set.deskKey, set.chairKey].filter((k): k is string => k !== null);
  return (
    <span aria-hidden="true" className="mr-2 flex gap-1">
      {keys.map((k) => {
        const item = items.find((i) => i.builtinKey === k);
        return item ? (
          <ItemSwatch
            key={k}
            item={item}
            atlas={atlas}
            catalogImages={catalogImages}
            label={k}
            override={
              catalogImages
                ? seatSetSwatch(
                    set,
                    setArt[set.setId ?? ""],
                    k === set.deskKey ? "desk" : "chair",
                    catalogImages.sizeOf,
                  )
                : null
            }
          />
        ) : (
          <span key={k} className="inline-block size-6" />
        );
      })}
    </span>
  );
}

/** A fixture's small picture from its catalog row; an empty slot of the same size while the row is missing. */
function FixturePreview({
  entry,
  atlas,
  catalogImages,
  items,
}: {
  entry: PaletteEntry;
  atlas: Atlas | null;
  catalogImages?: CatalogImages;
  items: readonly LayoutItem[];
}) {
  const item = items.find((i) => i.builtinKey === entry.sprite);
  return item ? (
    <span aria-hidden="true" className="mr-2 flex">
      <ItemSwatch item={item} atlas={atlas} catalogImages={catalogImages} label={entry.sprite} />
    </span>
  ) : (
    <span aria-hidden="true" className="mr-2 inline-block size-6" />
  );
}

/** The org's seat sets, then the catalog's fixtures, by group; a pressed entry is the armed tool and a second press disarms it. */
export function Palette({
  groups,
  armed,
  disabled,
  status,
  onRetry,
  onArm,
  initialQuery = "",
  atlas = null,
  catalogImages,
  previewItems = [],
  setArt = {},
}: PaletteProps) {
  const [query, setQuery] = useState(initialQuery);
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => filterPalette(groups, query), [groups, query]);
  return (
    <section className="flex flex-col gap-2 text-label font-normal text-text-primary">
      <h2 className="text-body font-semibold">{c.heading}</h2>
      {status === "loading" && <p role="status">{c.loading}</p>}
      {status === "error" && (
        <div className="flex flex-col gap-2">
          <p role="alert" className="text-danger">
            {c.failed}
          </p>
          <div>
            <Button variant="tonal" size="sm" onClick={onRetry}>
              {c.retry}
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor="palette-search" className="font-semibold">
          {c.searchLabel}
        </label>
        <div className="flex items-center gap-1">
          <input
            ref={inputRef}
            id="palette-search"
            type="text"
            autoComplete="off"
            value={query}
            placeholder={c.searchPlaceholder}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (paletteSearchKey(e.key, query) === "clear") {
                e.stopPropagation();
                setQuery("");
              }
            }}
            className="min-h-control w-full min-w-0 rounded-lg border border-border-strong bg-surface px-2 text-label font-normal text-text-primary"
          />
          {query !== "" && (
            <Button
              variant="text"
              size="sm"
              aria-label={c.clear}
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
            >
              ×
            </Button>
          )}
        </div>
      </div>
      {groups.length > 0 && shown.length === 0 && <p role="status">{c.noMatch}</p>}
      <div className="flex max-h-64 flex-col gap-2 overflow-auto rounded-md border border-divider p-2">
        {shown.map((g) => (
          <div key={g.group}>
            <h3 className="font-semibold">{g.group}</h3>
            <ul>
              {g.entries.map((e) => (
                <li key={paletteEntryKey(e)}>
                  <button
                    type="button"
                    aria-label={
                      e.set ? c.seatEntryLabel(e.name, c.seatModes[e.set.mode]) : undefined
                    }
                    aria-pressed={armed === paletteEntryKey(e)}
                    disabled={disabled}
                    onClick={() => onArm(e)}
                    className="flex min-h-control w-full cursor-pointer items-center rounded-lg px-2 text-left text-label font-normal text-text-primary enabled:hover:bg-tile disabled:cursor-not-allowed aria-pressed:bg-tile aria-pressed:font-semibold border-l-4 border-transparent aria-pressed:border-pixel-primary transition-[color,background-color,border-color,box-shadow,transform] duration-(--duration-ui) ease-out"
                  >
                    {e.set ? (
                      <SeatPreview
                        entry={e}
                        atlas={atlas}
                        catalogImages={catalogImages}
                        items={previewItems}
                        setArt={setArt}
                      />
                    ) : (
                      <FixturePreview
                        entry={e}
                        atlas={atlas}
                        catalogImages={catalogImages}
                        items={previewItems}
                      />
                    )}
                    {e.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

type PanelProps = {
  toolName: string | null;
  disabled: boolean;
  onPlace: (x: number, y: number) => void;
  onDone: () => void;
};

/** The keyboard path to place: shown only while a tool is armed. */
export function PlacePanel({ toolName, disabled, onPlace, onDone }: PanelProps) {
  const [x, setX] = useState("0");
  const [y, setY] = useState("0");
  const [bad, setBad] = useState(false);
  if (toolName === null) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const px = parseWhole(x);
    const py = parseWhole(y);
    setBad(px === null || py === null);
    if (px !== null && py !== null) onPlace(px, py);
  };

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-2 text-label font-normal text-text-primary"
    >
      <p role="status">{c.armed(toolName)}</p>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1">
          {c.x}
          <input
            inputMode="numeric"
            className={inputClass}
            value={x}
            aria-describedby={bad ? "place-bad" : undefined}
            onChange={(e) => setX(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-1">
          {c.y}
          <input
            inputMode="numeric"
            className={inputClass}
            value={y}
            aria-describedby={bad ? "place-bad" : undefined}
            onChange={(e) => setY(e.target.value)}
          />
        </label>
      </div>
      {bad && (
        <p id="place-bad" className="text-danger">
          {c.badTile}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant="tonal" size="sm" disabled={disabled}>
          {c.place}
        </Button>
        <Button variant="text" size="sm" onClick={onDone}>
          {c.done}
        </Button>
      </div>
    </form>
  );
}
