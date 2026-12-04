"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ColourKind } from "@/lib/character-options/types";
import { useApiFetch } from "../auth/api-fetch-context";
import { charactersCopy } from "../copy/characters";
import type { AvatarView } from "@/lib/sprites/avatar";
import { useAtlas } from "../roomlayout/useAtlas";
import { useSession } from "../session";
import { CharacterPreview } from "./CharacterPreview";
import { CharactersView, type CharactersHandlers } from "./CharactersView";
import { createCharactersApi, type WriteRun } from "./characters-api";
import {
  addPlan,
  canManageCharacters,
  defaultSelection,
  draftOf,
  holdLock,
  hiddenToggle,
  listOf,
  moveId,
  renamePlan,
  sampleLook,
  samplePreview,
  settleOption,
  type AddingState,
  type EditingState,
  type ListKey,
  type OptionError,
  type OptionRow,
  type Selection,
  type WriteOutcome,
} from "./characters-state";
import { useCharacterOptions } from "./useCharacterOptions";

const EMPTY_SELECTION: Selection = {
  skin: null,
  hair: null,
  shirt: null,
  pants: null,
  hairStyles: null,
};
const noop = () => {};
const NO_HANDLERS: CharactersHandlers = {
  onSelect: noop,
  onRenameStart: noop,
  onRenameChange: noop,
  onRenameSave: noop,
  onRenameCancel: noop,
  onToggleHidden: noop,
  onMove: noop,
  onAddStart: noop,
  onAddChange: noop,
  onAddSubmit: noop,
  onAddCancel: noop,
  onRetry: noop,
};

/** Characters page. Below Admin it shows the no-access message and mounts no data hook. */
export function CharactersPage() {
  const session = useSession();
  if (!canManageCharacters(session?.tier)) {
    return (
      <CharactersView
        access="forbidden"
        load={{ status: "ready", errorCode: null }}
        options={null}
        selection={EMPTY_SELECTION}
        busy={null}
        error={null}
        editing={null}
        adding={null}
        status={null}
        handlers={NO_HANDLERS}
      />
    );
  }
  return <CharactersLoaded />;
}

function CharactersLoaded() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createCharactersApi(apiFetch), [apiFetch]);
  const loaded = useCharacterOptions(api.load);
  const { data, reload } = loaded;
  const [picked, setPicked] = useState<Partial<Selection>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<OptionError | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [editing, setEditing] = useState<EditingState | null>(null);
  const [adding, setAdding] = useState<AddingState | null>(null);
  const [view, setView] = useState<AvatarView>("front");
  const { atlas, failed } = useAtlas();
  const focusAfter = useRef<string | null>(null);

  const selection = useMemo<Selection>(
    () => (data ? { ...defaultSelection(data), ...picked } : EMPTY_SELECTION),
    [data, picked],
  );

  const sample = useMemo(() => {
    if (!data) return null;
    return sampleLook(data, selection, draftOf(adding));
  }, [data, selection, adding]);
  const drawn = useMemo(
    () => (atlas && sample ? samplePreview(atlas.manifest, sample.look, view) : null),
    [atlas, sample, view],
  );

  // Restore focus to the moved row's button once the reloaded list is on screen.
  useEffect(() => {
    const key = focusAfter.current;
    if (!key || !data || busy) return;
    focusAfter.current = null;
    const [id, dir] = key.split(":");
    const other = dir === "up" ? "down" : "up";
    const find = (d: string) =>
      document.querySelector(`[data-move="${id}:${d}"]`) as HTMLButtonElement | null;
    const el = find(dir);
    (el && !el.disabled ? el : find(other))?.focus();
  }, [data, busy]);

  /** One write at a time: clears the messages, runs it, then settles and reloads. Resolves true when it succeeded. */
  const write = useCallback(
    async (
      list: ListKey,
      rowId: string | null,
      key: string,
      run: WriteRun,
      onDone: string,
    ): Promise<WriteOutcome> => {
      setBusy(key);
      setError(null);
      setStatus(null);
      // Hold the lock until the reload finishes, so no write goes out with a stale order.
      return holdLock(
        () => setBusy(null),
        async (): Promise<WriteOutcome> => {
          const settled = settleOption(await run(), list);
          if (settled.kind === "done") {
            setStatus(onDone);
            await reload();
            return { done: true, message: null };
          }
          if (settled.reload) {
            setError({ list, rowId, message: settled.message });
            await reload();
          }
          return { done: false, message: settled.message };
        },
      );
    },
    [reload],
  );

  const showRowError = (list: ListKey, rowId: string | null, message: string) =>
    setError({ list, rowId, message });

  const handlers: CharactersHandlers = {
    onSelect: (list, id) => setPicked((p) => ({ ...p, [list]: id })),
    onRenameStart: (list, row) => {
      setError(null);
      setEditing({ list, id: row.id, draft: row.name, error: null });
    },
    onRenameChange: (draft) => setEditing((e) => (e ? { ...e, draft, error: null } : e)),
    onRenameCancel: () => setEditing(null),
    onRenameSave: () => {
      if (!editing || !data) return;
      const { list, id } = editing;
      const row = listOf(data, list).find((r) => r.id === id);
      if (!row) return setEditing(null);
      const plan = renamePlan(row.name, editing.draft);
      if (plan.kind === "invalid") {
        return setEditing({ ...editing, error: charactersCopy.row.nameError });
      }
      if (plan.kind === "noop") return setEditing(null);
      void (async () => {
        const r = await write(
          list,
          id,
          id,
          () =>
            list === "hairStyles"
              ? api.patchHairStyle(id, plan.body)
              : api.patchColour(id, plan.body),
          charactersCopy.status.renamed(plan.body.name),
        );
        if (r.done) setEditing(null);
        else if (r.message) setEditing((e) => (e ? { ...e, error: r.message } : e));
      })();
    },
    onToggleHidden: (list, row: OptionRow) => {
      const body = hiddenToggle(row);
      void write(
        list,
        row.id,
        row.id,
        () =>
          list === "hairStyles" ? api.patchHairStyle(row.id, body) : api.patchColour(row.id, body),
        body.hidden
          ? charactersCopy.status.hidden(row.name)
          : charactersCopy.status.shown(row.name),
      ).then((r) => {
        if (!r.done && r.message) showRowError(list, row.id, r.message);
      });
    },
    onMove: (list, row, delta) => {
      if (!data) return;
      const ids = moveId(
        listOf(data, list).map((r) => r.id),
        row.id,
        delta,
      );
      if (!ids) return;
      focusAfter.current = `${row.id}:${delta < 0 ? "up" : "down"}`;
      void write(
        list,
        null,
        row.id,
        () => (list === "hairStyles" ? api.reorderHairStyles(ids) : api.reorderColours(list, ids)),
        charactersCopy.status.moved(row.name, ids.indexOf(row.id) + 1, ids.length),
      ).then((r) => {
        if (!r.done && r.message) showRowError(list, null, r.message);
      });
    },
    onAddStart: (kind: ColourKind) => {
      setError(null);
      setAdding({ kind, name: "", hex: "#", nameError: null, hexError: null });
    },
    onAddChange: (patch) =>
      setAdding((a) => (a ? { ...a, ...patch, nameError: null, hexError: null } : a)),
    onAddCancel: () => setAdding(null),
    onAddSubmit: () => {
      if (!adding || !data) return;
      const plan = addPlan(adding.kind, data.colours[adding.kind].length, adding.name, adding.hex);
      if (plan.kind === "limit") {
        return setAdding({ ...adding, nameError: charactersCopy.errors.limit });
      }
      if (plan.kind === "invalid") {
        return setAdding(
          plan.field === "name"
            ? { ...adding, nameError: charactersCopy.add.nameError }
            : { ...adding, hexError: charactersCopy.add.hexError },
        );
      }
      void write(
        adding.kind,
        null,
        "add",
        () => api.createColour(plan.body),
        charactersCopy.status.added(plan.body.name),
      ).then((r) => {
        if (r.done) setAdding(null);
        else if (r.message) {
          setAdding((a) => (a ? { ...a, nameError: r.message } : a));
        }
      });
    },
    onRetry: () => void reload(),
  };

  return (
    <CharactersView
      access="ok"
      load={loaded}
      options={data}
      selection={selection}
      busy={busy}
      error={error}
      editing={editing}
      adding={adding}
      status={status}
      handlers={handlers}
      preview={
        <CharacterPreview
          atlas={atlas}
          atlasFailed={failed}
          sample={drawn}
          parts={sample?.parts ?? []}
          view={view}
          onViewChange={setView}
        />
      }
    />
  );
}
