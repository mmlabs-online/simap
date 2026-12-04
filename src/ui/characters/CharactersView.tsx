import type { ReactNode } from "react";
import { COLOUR_KINDS, type CharacterOptionsDto } from "@/lib/character-options/types";
import { apiErrorMessage } from "../copy/api";
import { charactersCopy } from "../copy/characters";
import { groupsCopy } from "../copy/groups";
import { Button } from "../Button";
import { Card } from "../Card";
import { OptionList, type OptionListHandlers } from "./OptionList";
import {
  listOf,
  type AddingState,
  type EditingState,
  type ListKey,
  type OptionError,
  type OptionRow,
  type Selection,
} from "./characters-state";

const copy = charactersCopy;

export type CharactersHandlers = {
  onSelect: (list: ListKey, id: string) => void;
  onRenameStart: (list: ListKey, row: OptionRow) => void;
  onRenameChange: OptionListHandlers["onRenameChange"];
  onRenameSave: () => void;
  onRenameCancel: () => void;
  onToggleHidden: (list: ListKey, row: OptionRow) => void;
  onMove: (list: ListKey, row: OptionRow, delta: -1 | 1) => void;
  onAddStart: OptionListHandlers["onAddStart"];
  onAddChange: OptionListHandlers["onAddChange"];
  onAddSubmit: () => void;
  onAddCancel: () => void;
  onRetry: () => void;
};

export type CharactersViewProps = {
  access: "ok" | "forbidden";
  load: { status: "loading" | "error" | "ready"; errorCode: string | null };
  options: CharacterOptionsDto | null;
  selection: Selection;
  busy: string | null;
  error: OptionError | null;
  editing: EditingState | null;
  adding: AddingState | null;
  status: string | null;
  handlers: CharactersHandlers;
  /** The live preview of the sample character; shown beside the lists. */
  preview?: ReactNode;
};

const bind = (h: CharactersHandlers, list: ListKey): OptionListHandlers => ({
  onSelect: (id) => h.onSelect(list, id),
  onRenameStart: (row) => h.onRenameStart(list, row),
  onRenameChange: h.onRenameChange,
  onRenameSave: h.onRenameSave,
  onRenameCancel: h.onRenameCancel,
  onToggleHidden: (row) => h.onToggleHidden(list, row),
  onMove: (row, delta) => h.onMove(list, row, delta),
  onAddStart: h.onAddStart,
  onAddChange: h.onAddChange,
  onAddSubmit: h.onAddSubmit,
  onAddCancel: h.onAddCancel,
});

function Header() {
  return (
    <div className="flex flex-col gap-1">
      <p className="font-mono text-caption font-medium uppercase tracking-widest text-text-secondary">
        {copy.eyebrow}
      </p>
      <h1 className="text-display text-text-primary">
        {copy.title}
        <span aria-hidden="true" className="text-workspace-primary">
          .
        </span>
      </h1>
      <p className="text-label text-text-secondary">{copy.intro}</p>
    </div>
  );
}

/** The Characters page body. Pure: data and handlers come from props. */
export function CharactersView({
  access,
  load,
  options,
  selection,
  busy,
  error,
  editing,
  adding,
  status,
  handlers,
  preview,
}: CharactersViewProps) {
  const list = (key: ListKey, title: string) => (
    <OptionList
      key={key}
      list={key}
      title={title}
      rows={options ? listOf(options, key) : []}
      selectedId={selection[key]}
      busy={busy}
      error={error?.list === key ? error : null}
      editing={editing?.list === key ? editing : null}
      adding={adding && adding.kind === key ? adding : null}
      handlers={bind(handlers, key)}
    />
  );
  return (
    <div className="page-library flex flex-col gap-6">
      <Header />

      {access === "forbidden" && (
        <Card className="px-6 py-12 text-center">
          <p role="alert" className="text-label text-text-secondary">
            {copy.noAccess}
          </p>
        </Card>
      )}

      {access === "ok" && load.status === "loading" && (
        <Card className="h-48 animate-pulse">
          <div aria-busy="true" aria-label={copy.loading} className="size-full" />
        </Card>
      )}

      {access === "ok" && load.status === "error" && (
        <Card className="flex flex-col items-start gap-3 p-4">
          <p role="alert" className="text-label font-semibold text-danger">
            {apiErrorMessage(load.errorCode ?? "internal")}
          </p>
          <Button variant="tonal" size="sm" onClick={handlers.onRetry}>
            {groupsCopy.retry}
          </Button>
        </Card>
      )}

      {access === "ok" && load.status === "ready" && options && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          {preview && (
            <aside className="lg:order-2 lg:sticky lg:top-4 lg:self-start">{preview}</aside>
          )}
          <div className="flex min-w-0 flex-col gap-8">
            <section aria-labelledby="characters-colours" className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h2 id="characters-colours" className="text-subtitle text-text-primary">
                  {copy.colours.heading}
                </h2>
                <p className="text-label text-text-secondary">{copy.colours.intro}</p>
              </div>
              {COLOUR_KINDS.map((k) => list(k, copy.kinds[k]))}
            </section>
            <section aria-labelledby="characters-hair-styles" className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h2 id="characters-hair-styles" className="text-subtitle text-text-primary">
                  {copy.hairStyles.heading}
                </h2>
                <p className="text-label text-text-secondary">{copy.hairStyles.intro}</p>
              </div>
              {list("hairStyles", copy.hairStyles.listLabel)}
            </section>
            <p role="status" className="text-caption text-text-secondary">
              {status}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
