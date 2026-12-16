import { useId } from "react";
import type { WardrobeItemDto, WardrobeSlot } from "@/lib/wardrobe/types";
import { isUploadSlot, WARDROBE_LIMITS, type UploadSlot } from "@/lib/wardrobe/types";
import { charactersCopy } from "../copy/characters";
import { Button } from "../Button";
import { Card } from "../Card";
import { Pill } from "../Chip";
import { DialogField } from "../EntityFormDialog";
import {
  canPreviewItem,
  counts,
  priceText,
  type ItemEditing,
  type ItemError,
} from "./characters-state";

const copy = charactersCopy;

export type ItemListHandlers = {
  onPreview: (item: WardrobeItemDto) => void;
  onRenameStart: (item: WardrobeItemDto) => void;
  onRenameChange: (draft: string) => void;
  onRenameSave: () => void;
  onRenameCancel: () => void;
  onPriceStart: (item: WardrobeItemDto) => void;
  onPriceSave: () => void;
  onToggleHidden: (item: WardrobeItemDto) => void;
  onMove: (item: WardrobeItemDto, delta: -1 | 1) => void;
  onUpload: (slot: UploadSlot) => void;
  onReplace: (item: WardrobeItemDto) => void;
};

export type ItemListProps = {
  slot: WardrobeSlot;
  rows: readonly WardrobeItemDto[];
  selectedId: string | null;
  /** The id of the write in flight; every mutating button is disabled while it is set. */
  busy: string | null;
  error: ItemError | null;
  editing: ItemEditing | null;
  handlers: ItemListHandlers;
};

function Row({
  row,
  index,
  total,
  selected,
  busy,
  error,
  editing,
  handlers,
}: {
  row: WardrobeItemDto;
  index: number;
  total: number;
  selected: boolean;
  busy: boolean;
  error: string | null;
  editing: ItemEditing | null;
  handlers: ItemListHandlers;
}) {
  const id = useId();
  const r = copy.row;
  const previewable = canPreviewItem(row);
  const priceEdit = editing?.field === "price";
  return (
    <li className="flex flex-col gap-2 px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {editing ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (priceEdit) handlers.onPriceSave();
                else handlers.onRenameSave();
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") handlers.onRenameCancel();
              }}
            >
              {priceEdit ? (
                <>
                  <DialogField
                    label={r.priceField}
                    icon="lock"
                    type="text"
                    inputMode="numeric"
                    value={editing.draft}
                    autoComplete="off"
                    autoFocus
                    aria-invalid={editing.error ? true : undefined}
                    aria-describedby={`${id}-hint${editing.error ? ` ${id}-edit` : ""}`}
                    onChange={(e) => handlers.onRenameChange(e.target.value)}
                  />
                  <p id={`${id}-hint`} className="text-caption text-text-secondary">
                    {r.priceHint}
                  </p>
                </>
              ) : (
                <DialogField
                  label={r.renameField}
                  icon="edit"
                  value={editing.draft}
                  maxLength={WARDROBE_LIMITS.name}
                  autoComplete="off"
                  autoFocus
                  aria-invalid={editing.error ? true : undefined}
                  aria-describedby={editing.error ? `${id}-edit` : undefined}
                  onChange={(e) => handlers.onRenameChange(e.target.value)}
                />
              )}
              {editing.error && (
                <p id={`${id}-edit`} role="alert" className="text-caption text-danger">
                  {editing.error}
                </p>
              )}
              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={busy}>
                  {r.save}
                </Button>
                <Button variant="tonal" size="sm" onClick={handlers.onRenameCancel}>
                  {r.cancel}
                </Button>
              </div>
            </form>
          ) : (
            <p className="flex flex-wrap items-center gap-2 text-label font-medium text-text-primary">
              <span className="min-w-0 break-words">{row.name}</span>
              {row.recolourable && <Pill label={copy.items.recolourable} />}
              {row.hidden && <Pill label={copy.hidden} />}
              <Pill label={priceText(row.price)} />
            </p>
          )}
          {!editing && !previewable && (
            <p className="text-caption text-text-secondary">{copy.items.noPreview}</p>
          )}
        </div>
        {!editing && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant={selected ? "filled" : "tonal"}
              size="sm"
              icon={selected ? "check" : undefined}
              aria-pressed={selected}
              aria-label={r.previewLabel(row.name)}
              disabled={!previewable}
              onClick={() => handlers.onPreview(row)}
            >
              {r.preview}
            </Button>
            {row.builtinKey === null && (
              <Button
                variant="tonal"
                size="sm"
                icon="upload"
                aria-label={r.replaceLabel(row.name)}
                disabled={busy}
                onClick={() => handlers.onReplace(row)}
              >
                {r.replace}
              </Button>
            )}
            <Button
              variant="tonal"
              size="sm"
              icon="lock"
              aria-label={r.priceLabel(row.name)}
              disabled={busy}
              onClick={() => handlers.onPriceStart(row)}
            >
              {r.price}
            </Button>
            <Button
              variant="tonal"
              size="sm"
              icon="edit"
              aria-label={r.renameLabel(row.name)}
              disabled={busy}
              onClick={() => handlers.onRenameStart(row)}
            >
              {r.rename}
            </Button>
            <Button
              variant="tonal"
              size="sm"
              aria-label={row.hidden ? r.showLabel(row.name) : r.hideLabel(row.name)}
              disabled={busy}
              onClick={() => handlers.onToggleHidden(row)}
            >
              {row.hidden ? r.show : r.hide}
            </Button>
            <Button
              variant="tonal"
              size="sm"
              icon="arrow_upward"
              aria-label={r.moveUpLabel(row.name)}
              data-move={`${row.id}:up`}
              disabled={busy || index === 0}
              onClick={() => handlers.onMove(row, -1)}
            />
            <Button
              variant="tonal"
              size="sm"
              icon="arrow_downward"
              aria-label={r.moveDownLabel(row.name)}
              data-move={`${row.id}:down`}
              disabled={busy || index === total - 1}
              onClick={() => handlers.onMove(row, 1)}
            />
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

/** One slot's items with rename, hide, show, reorder and preview. Pure. */
export function ItemList({
  slot,
  rows,
  selectedId,
  busy,
  error,
  editing,
  handlers,
}: ItemListProps) {
  const headingId = useId();
  const capId = useId();
  const full = rows.length >= WARDROBE_LIMITS.perSlot;
  const { visible, hidden } = counts(rows);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={headingId} className="text-label font-semibold text-text-primary">
          {copy.items.slots[slot]}
        </h3>
        <p className="text-caption text-text-secondary">{copy.counts(visible, hidden)}</p>
        {isUploadSlot(slot) && (
          <Button
            variant="tonal"
            size="sm"
            icon="upload"
            aria-label={copy.upload.buttonLabel(copy.upload.slotOne[slot])}
            aria-describedby={full ? capId : undefined}
            disabled={busy !== null || full}
            onClick={() => handlers.onUpload(slot)}
          >
            {copy.upload.button}
          </Button>
        )}
      </div>
      {full && isUploadSlot(slot) && (
        <p id={capId} className="text-caption text-text-secondary">
          {copy.upload.capNote(WARDROBE_LIMITS.perSlot)}
        </p>
      )}
      <Card>
        {rows.length === 0 ? (
          <p className="px-5 py-4 text-caption text-text-secondary">{copy.items.empty}</p>
        ) : (
          <ul role="list" className="divide-y divide-divider">
            {rows.map((row, index) => (
              <Row
                key={row.id}
                row={row}
                index={index}
                total={rows.length}
                selected={row.id === selectedId}
                busy={busy !== null}
                error={error?.rowId === row.id ? error.message : null}
                editing={editing?.id === row.id ? editing : null}
                handlers={handlers}
              />
            ))}
          </ul>
        )}
      </Card>
      {error && error.rowId === null && (
        <p role="alert" className="text-label text-danger">
          {error.message}
        </p>
      )}
    </section>
  );
}
