"use client";

import { useEffect, useId, useState } from "react";
import type { MapItemDto } from "@/lib/map-items/types";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import { apiErrorMessage } from "../copy/api";
import { groupsCopy } from "../copy/groups";
import { mapItemsCopy } from "../copy/mapItems";
import { Button } from "../Button";
import { Card } from "../Card";
import { Pill } from "../Chip";
import type { ListState } from "../groups/ListSection";
import { useList } from "../groups/useList";
import { SeatSetArtDialog } from "./SeatSetArtDialog";
import { SeatSetDialog } from "./SeatSetDialog";
import type { SeatSetsApi } from "./seat-sets-api";
import { hiddenToggle, itemLabel, settleSeatSet } from "./seat-sets-state";

const copy = mapItemsCopy.seatSets;
const REASON_DISABLED = "aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

export type SeatSetsSectionViewProps = {
  sets: ListState<SeatSetDto>;
  items: readonly MapItemDto[];
  /** False while the catalog is not loaded: New and Edit stay disabled. */
  itemsReady: boolean;
  busyId: string | null;
  rowError: string | null;
  status: string | null;
  onCreate: () => void;
  onEdit: (set: SeatSetDto) => void;
  onArt: (set: SeatSetDto) => void;
  onToggleHidden: (set: SeatSetDto) => void;
  onRetry: () => void;
};

function Row({
  set,
  items,
  itemsReady,
  busy,
  onEdit,
  onArt,
  onToggleHidden,
}: {
  set: SeatSetDto;
  items: readonly MapItemDto[];
  itemsReady: boolean;
  busy: boolean;
  onEdit: (set: SeatSetDto) => void;
  onArt: (set: SeatSetDto) => void;
  onToggleHidden: (set: SeatSetDto) => void;
}) {
  const reasonId = useId();
  const locked = hiddenToggle(set) === null;
  return (
    <li className="flex flex-col gap-1 px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex flex-wrap items-center gap-2 text-label font-medium text-text-primary">
            <span className="min-w-0 break-words">{set.name}</span>
            {set.isDefault && <Pill tone="accent" label={copy.default} />}
            {set.hidden && <Pill label={copy.hidden} />}
          </p>
          <p className="text-caption text-text-secondary">
            {copy.summary(
              copy.modes[set.mode],
              itemLabel(items, set.deskKey),
              itemLabel(items, set.chairKey),
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="tonal"
            size="sm"
            icon="palette"
            aria-label={copy.art.buttonLabel(set.name)}
            onClick={() => onArt(set)}
          >
            {copy.art.button}
          </Button>
          <Button
            variant="tonal"
            size="sm"
            icon="edit"
            aria-label={copy.editLabel(set.name)}
            disabled={!itemsReady}
            onClick={() => onEdit(set)}
          >
            {copy.edit}
          </Button>
          {locked ? (
            <Button
              variant="tonal"
              size="sm"
              aria-label={copy.hideLabel(set.name)}
              aria-disabled="true"
              aria-describedby={reasonId}
              className={REASON_DISABLED}
              onClick={() => {}}
            >
              {copy.hide}
            </Button>
          ) : (
            <Button
              variant="tonal"
              size="sm"
              aria-label={set.hidden ? copy.showLabel(set.name) : copy.hideLabel(set.name)}
              disabled={busy}
              onClick={() => onToggleHidden(set)}
            >
              {set.hidden ? copy.show : copy.hide}
            </Button>
          )}
        </div>
      </div>
      {locked && (
        <p id={reasonId} className="text-caption text-text-secondary">
          {copy.defaultReason(set.name)}
        </p>
      )}
    </li>
  );
}

/** The Seat sets section. Pure: data and handlers come from props. */
export function SeatSetsSectionView({
  sets,
  items,
  itemsReady,
  busyId,
  rowError,
  status,
  onCreate,
  onEdit,
  onArt,
  onToggleHidden,
  onRetry,
}: SeatSetsSectionViewProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={headingId} className="text-subtitle text-text-primary">
            {copy.heading}
          </h2>
          <p className="text-label text-text-secondary">{copy.intro}</p>
        </div>
        <Button icon="add" disabled={!itemsReady} onClick={onCreate}>
          {copy.create}
        </Button>
      </div>

      {sets.status === "loading" && (
        <Card className="h-24 animate-pulse">
          <div aria-busy="true" aria-label={copy.loading} className="size-full" />
        </Card>
      )}

      {sets.status === "error" && (
        <Card className="flex flex-col items-start gap-3 p-4">
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(sets.errorCode ?? "internal")}
          </p>
          <Button variant="tonal" size="sm" onClick={onRetry}>
            {groupsCopy.retry}
          </Button>
        </Card>
      )}

      {sets.status === "ready" && (
        <Card>
          <ul role="list" className="divide-y divide-divider">
            {sets.items.map((set) => (
              <Row
                key={set.id}
                set={set}
                items={items}
                itemsReady={itemsReady}
                busy={busyId === set.id}
                onEdit={onEdit}
                onArt={onArt}
                onToggleHidden={onToggleHidden}
              />
            ))}
          </ul>
        </Card>
      )}

      {rowError && (
        <p role="alert" className="text-label text-danger">
          {rowError}
        </p>
      )}
      {status && (
        <p role="status" className="text-caption text-text-secondary">
          {status}
        </p>
      )}
    </section>
  );
}

type Dialog =
  | { kind: "none" }
  | { kind: "create" }
  | { kind: "edit"; id: string }
  | { kind: "art"; id: string };

/** The Seat sets section with its own list, dialog and hide/show. `items` is the page's catalog list. */
export function SeatSetsSection({
  api,
  items,
}: {
  api: SeatSetsApi;
  items: ListState<MapItemDto>;
}) {
  const sets = useList(api.list);
  const [dialog, setDialog] = useState<Dialog>({ kind: "none" });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const editing = dialog.kind === "edit" ? sets.items.find((s) => s.id === dialog.id) : undefined;
  const arting = dialog.kind === "art" ? sets.items.find((s) => s.id === dialog.id) : undefined;
  useEffect(() => {
    if (
      (dialog.kind === "edit" || dialog.kind === "art") &&
      sets.status === "ready" &&
      !editing &&
      !arting
    ) {
      setDialog({ kind: "none" });
    }
  }, [dialog, sets.status, editing, arting]);

  async function toggle(set: SeatSetDto) {
    const body = hiddenToggle(set);
    if (!body) return;
    setBusyId(set.id);
    setRowError(null);
    setStatus(null);
    const result = await api.patch(set.id, body);
    setBusyId(null);
    const settled = settleSeatSet(result);
    if (settled.kind === "error") return setRowError(settled.message);
    setStatus(body.hidden ? copy.hiddenStatus(set.name) : copy.shownStatus(set.name));
    void sets.reload();
  }

  const saved = (name: string) => {
    setDialog({ kind: "none" });
    setRowError(null);
    setStatus(copy.savedStatus(name));
    void sets.reload();
  };

  return (
    <>
      <SeatSetsSectionView
        sets={sets}
        items={items.items}
        itemsReady={items.status === "ready"}
        busyId={busyId}
        rowError={rowError}
        status={status}
        onCreate={() => setDialog({ kind: "create" })}
        onEdit={(set) => setDialog({ kind: "edit", id: set.id })}
        onArt={(set) => setDialog({ kind: "art", id: set.id })}
        onToggleHidden={(set) => void toggle(set)}
        onRetry={() => void sets.reload()}
      />
      {dialog.kind === "create" && (
        <SeatSetDialog
          api={api}
          set={null}
          sets={sets.items}
          items={items.items}
          onClose={() => setDialog({ kind: "none" })}
          onSaved={saved}
        />
      )}
      {dialog.kind === "edit" && editing && (
        <SeatSetDialog
          key={editing.id}
          api={api}
          set={editing}
          sets={sets.items}
          items={items.items}
          onClose={() => setDialog({ kind: "none" })}
          onSaved={saved}
        />
      )}
      {dialog.kind === "art" && arting && (
        <SeatSetArtDialog
          key={arting.id}
          api={api}
          set={arting}
          onReload={sets.reload}
          onClose={() => setDialog({ kind: "none" })}
          onGone={() => {
            setDialog({ kind: "none" });
            void sets.reload();
          }}
        />
      )}
    </>
  );
}
