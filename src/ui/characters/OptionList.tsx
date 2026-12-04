import { useId } from "react";
import type { ColourDto, ColourKind } from "@/lib/character-options/types";
import { CHARACTER_OPTION_LIMITS } from "@/lib/character-options/types";
import { charactersCopy } from "../copy/characters";
import { Button } from "../Button";
import { Card } from "../Card";
import { Pill } from "../Chip";
import { DialogField } from "../EntityFormDialog";
import { AddColourForm, ToneChips, type AddColourFormProps } from "./AddColourForm";
import {
  counts,
  isLastVisible,
  type AddingState,
  type EditingState,
  type ListKey,
  type OptionError,
  type OptionRow,
} from "./characters-state";

const copy = charactersCopy;
const COLOUR_LISTS = new Set<ListKey>(["skin", "hair", "shirt", "pants"]);

export type OptionListHandlers = {
  onSelect: (id: string) => void;
  onRenameStart: (row: OptionRow) => void;
  onRenameChange: (draft: string) => void;
  onRenameSave: () => void;
  onRenameCancel: () => void;
  onToggleHidden: (row: OptionRow) => void;
  onMove: (row: OptionRow, delta: -1 | 1) => void;
  onAddStart: (kind: ColourKind) => void;
  onAddChange: AddColourFormProps["onChange"];
  onAddSubmit: () => void;
  onAddCancel: () => void;
};

export type OptionListProps = {
  list: ListKey;
  title: string;
  rows: readonly OptionRow[];
  selectedId: string | null;
  /** The id of the write in flight; every mutating button is disabled while it is set. */
  busy: string | null;
  error: OptionError | null;
  editing: EditingState | null;
  adding: AddingState | null;
  handlers: OptionListHandlers;
};

function Row({
  list,
  row,
  index,
  rows,
  selected,
  busy,
  error,
  editing,
  handlers,
}: {
  list: ListKey;
  row: OptionRow;
  index: number;
  rows: readonly OptionRow[];
  selected: boolean;
  busy: boolean;
  error: string | null;
  editing: EditingState | null;
  handlers: OptionListHandlers;
}) {
  const id = useId();
  const last = isLastVisible(rows, row.id);
  const colour = list === "hairStyles" ? null : (row as ColourDto);
  const r = copy.row;
  return (
    <li className="flex flex-col gap-2 px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {colour && (
          <span
            aria-hidden="true"
            className="size-8 flex-none rounded-md border border-divider"
            style={{ backgroundColor: colour.hex }}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {editing ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                handlers.onRenameSave();
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") handlers.onRenameCancel();
              }}
            >
              <DialogField
                label={r.renameField}
                icon="edit"
                value={editing.draft}
                maxLength={CHARACTER_OPTION_LIMITS.name}
                autoComplete="off"
                autoFocus
                aria-invalid={editing.error ? true : undefined}
                aria-describedby={editing.error ? `${id}-edit` : undefined}
                onChange={(e) => handlers.onRenameChange(e.target.value)}
              />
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
              {colour && (
                <span className="font-mono text-caption text-text-secondary">{colour.hex}</span>
              )}
              {row.hidden && <Pill label={copy.hidden} />}
            </p>
          )}
          {colour && !editing && <ToneChips tones={colour.tones} />}
        </div>
        {!editing && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant={selected ? "filled" : "tonal"}
              size="sm"
              icon={selected ? "check" : undefined}
              aria-pressed={selected}
              aria-label={r.previewLabel(row.name)}
              onClick={() => handlers.onSelect(row.id)}
            >
              {r.preview}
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
              aria-describedby={last ? `${id}-last` : undefined}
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
              disabled={busy || index === rows.length - 1}
              onClick={() => handlers.onMove(row, 1)}
            />
          </div>
        )}
      </div>
      {last && !editing && (
        <p id={`${id}-last`} className="text-caption text-text-secondary">
          {r.lastVisibleHint(list === "hairStyles" ? copy.hairStyles.lower : copy.kindsLower[list])}
        </p>
      )}
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

/** One list of options (a colour kind or the hair styles) with its rows, rename, add and counts. Pure. */
export function OptionList({
  list,
  title,
  rows,
  selectedId,
  busy,
  error,
  editing,
  adding,
  handlers,
}: OptionListProps) {
  const headingId = useId();
  const { visible, hidden } = counts(rows);
  const isColour = COLOUR_LISTS.has(list);
  const full = rows.length >= CHARACTER_OPTION_LIMITS.perList;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={headingId} className="text-label font-semibold text-text-primary">
          {title}
        </h3>
        <p className="text-caption text-text-secondary">{copy.counts(visible, hidden)}</p>
      </div>
      <Card>
        <ul role="list" className="divide-y divide-divider">
          {rows.map((row, index) => (
            <Row
              key={row.id}
              list={list}
              row={row}
              index={index}
              rows={rows}
              selected={row.id === selectedId}
              busy={busy !== null}
              error={error?.rowId === row.id ? error.message : null}
              editing={editing?.id === row.id ? editing : null}
              handlers={handlers}
            />
          ))}
        </ul>
        {isColour && adding && (
          <AddColourForm
            kind={adding.kind}
            name={adding.name}
            hex={adding.hex}
            nameError={adding.nameError}
            hexError={adding.hexError}
            busy={busy !== null}
            onChange={handlers.onAddChange}
            onSubmit={handlers.onAddSubmit}
            onCancel={handlers.onAddCancel}
          />
        )}
        {isColour && !adding && (
          <div className="flex flex-col items-start gap-1 border-t border-divider px-5 py-3">
            <Button
              variant="tonal"
              size="sm"
              icon="add"
              disabled={busy !== null || full}
              onClick={() => handlers.onAddStart(list as ColourKind)}
            >
              {copy.add.button}
            </Button>
            {full && <p className="text-caption text-text-secondary">{copy.add.limitNote}</p>}
          </div>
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
