"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ColourKind } from "@/lib/character-options/types";
import { useApiFetch } from "../auth/api-fetch-context";
import { charactersCopy } from "../copy/characters";
import { formatPoints } from "../points/history-format";
import type { AvatarView } from "@/lib/sprites/avatar";
import { useAtlas } from "../roomlayout/useAtlas";
import { useSession } from "../session";
import { ItemUploadDialog } from "./ItemUploadDialog";
import { useItemUpload } from "./useItemUpload";
import { useItemSheet } from "./useItemSheet";
import { bumpGeneration } from "./item-sheet-state";
import { withSheets } from "../roomlayout/frame-source";
import { useWornPreview } from "./useWornPreview";
import { CharacterPreview } from "./CharacterPreview";
import { CharactersView, type CharactersHandlers, type ItemsViewProps } from "./CharactersView";
import { WARDROBE_SLOTS, type WardrobeItemDto } from "@/lib/wardrobe/types";
import { createCharactersApi, type WriteRun } from "./characters-api";
import { createWardrobeApi } from "./wardrobe-api";
import { useLoaded } from "./useLoaded";
import {
  addPlan,
  canManageCharacters,
  defaultSelection,
  draftOf,
  holdLock,
  hiddenToggle,
  itemsOf,
  listOf,
  moveId,
  renamePlan,
  pricePlan,
  priceErrorMessage,
  sampleLook,
  samplePreview,
  settleItem,
  settleOption,
  type AddingState,
  type EditingState,
  type ItemEditing,
  type ItemError,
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
const NO_ITEMS: ItemsViewProps = {
  load: { status: "ready", errorCode: null },
  data: null,
  selectedId: null,
  error: null,
  editing: null,
  handlers: {
    onPreview: noop,
    onRenameStart: noop,
    onRenameChange: noop,
    onRenameSave: noop,
    onRenameCancel: noop,
    onPriceStart: noop,
    onPriceSave: noop,
    onToggleHidden: noop,
    onMove: noop,
    onUpload: noop,
    onReplace: noop,
    onRetry: noop,
  },
};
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
        items={NO_ITEMS}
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
  const wardrobeApi = useMemo(() => createWardrobeApi(apiFetch), [apiFetch]);
  const items = useLoaded(wardrobeApi.load);
  const { data: itemsData, reload: reloadItems } = items;
  const [itemPick, setItemPick] = useState<string | null>(null);
  const [itemEditing, setItemEditing] = useState<ItemEditing | null>(null);
  const [itemError, setItemError] = useState<ItemError | null>(null);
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

  const pickedItem = useMemo<WardrobeItemDto | null>(() => {
    if (!itemsData || !itemPick) return null;
    for (const slot of WARDROBE_SLOTS) {
      const found = itemsOf(itemsData, slot).find((i) => i.id === itemPick);
      if (found) return found;
    }
    return null;
  }, [itemsData, itemPick]);

  const [generations, setGenerations] = useState<ReadonlyMap<string, number>>(new Map());
  const sheet = useItemSheet(atlas, pickedItem, generations);
  const merged = useMemo(
    () => (atlas && sheet.layer ? withSheets(atlas, [sheet.layer]) : atlas),
    [atlas, sheet.layer],
  );
  const generation = pickedItem ? (generations.get(pickedItem.id) ?? 0) : 0;
  const sample = useMemo(() => {
    if (!data) return null;
    return sampleLook(data, selection, draftOf(adding), pickedItem, generation);
  }, [data, selection, adding, pickedItem, generation]);
  const sheetWait = sheet.status === "loading" || sheet.status === "failed";
  const drawn = useMemo(
    () =>
      merged && sample && !sheetWait ? samplePreview(merged.manifest, sample.look, view) : null,
    [merged, sample, view, sheetWait],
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
  }, [data, itemsData, busy]);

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
      setItemError(null);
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

  /** The item twin of `write`: same lock, reloads the items. */
  const writeItem = useCallback(
    async (
      slot: WardrobeItemDto["slot"],
      rowId: string | null,
      key: string,
      run: WriteRun,
      onDone: string,
      messageOf?: (code: string) => string,
    ): Promise<WriteOutcome> => {
      setBusy(key);
      setError(null);
      setItemError(null);
      setStatus(null);
      return holdLock(
        () => setBusy(null),
        async (): Promise<WriteOutcome> => {
          const settled = settleItem(await run(), messageOf);
          if (settled.kind === "done") {
            setStatus(onDone);
            await reloadItems();
            return { done: true, message: null };
          }
          if (settled.reload) {
            setItemError({ slot, rowId, message: settled.message });
            await reloadItems();
          }
          return { done: false, message: settled.message };
        },
      );
    },
    [reloadItems],
  );

  const upload = useItemUpload({
    wardrobeApi,
    reloadItems,
    busy,
    setBusy,
    setStatus,
    setItemError,
    onReplaced: (id) => setGenerations((g) => bumpGeneration(g, id)),
  });
  const baseSample = useMemo(
    () => (data ? (sampleLook(data, selection, null)?.look ?? null) : null),
    [data, selection],
  );
  const worn = useWornPreview(atlas, failed, baseSample, upload.form);

  const itemHandlers: ItemsViewProps["handlers"] = {
    onUpload: upload.openCreate,
    onReplace: upload.openReplace,
    onPreview: (item) => setItemPick((p) => (p === item.id ? null : item.id)),
    onRenameStart: (item) => {
      setError(null);
      setItemError(null);
      setEditing(null);
      setItemEditing({ slot: item.slot, id: item.id, draft: item.name, error: null });
    },
    onRenameChange: (draft) => setItemEditing((e) => (e ? { ...e, draft, error: null } : e)),
    onRenameCancel: () => setItemEditing(null),
    onRenameSave: () => {
      if (!itemEditing || !itemsData) return;
      const { slot, id } = itemEditing;
      const row = itemsOf(itemsData, slot).find((i) => i.id === id);
      if (!row) return setItemEditing(null);
      const plan = renamePlan(row.name, itemEditing.draft);
      if (plan.kind === "invalid") {
        return setItemEditing({ ...itemEditing, error: charactersCopy.row.nameError });
      }
      if (plan.kind === "noop") return setItemEditing(null);
      void (async () => {
        const r = await writeItem(
          slot,
          id,
          id,
          () => wardrobeApi.patchItem(id, plan.body),
          charactersCopy.status.renamed(plan.body.name),
        );
        if (r.done) setItemEditing(null);
        else if (r.message) setItemEditing((e) => (e ? { ...e, error: r.message } : e));
      })();
    },
    onPriceStart: (item) => {
      setError(null);
      setItemError(null);
      setEditing(null);
      setItemEditing({
        slot: item.slot,
        id: item.id,
        field: "price",
        draft: item.price === null ? "" : String(item.price),
        error: null,
      });
    },
    onPriceSave: () => {
      if (!itemEditing || !itemsData) return;
      const { slot, id } = itemEditing;
      const row = itemsOf(itemsData, slot).find((i) => i.id === id);
      if (!row) return setItemEditing(null);
      const plan = pricePlan(row.price, itemEditing.draft);
      if (plan.kind === "invalid") {
        return setItemEditing({ ...itemEditing, error: charactersCopy.row.priceError });
      }
      if (plan.kind === "noop") return setItemEditing(null);
      const { price } = plan.body;
      void (async () => {
        const r = await writeItem(
          slot,
          id,
          id,
          () => wardrobeApi.patchItem(id, plan.body),
          price === null
            ? charactersCopy.status.madeFree(row.name)
            : charactersCopy.status.priced(row.name, formatPoints(price)),
          priceErrorMessage,
        );
        if (r.done) setItemEditing(null);
        else if (r.message) setItemEditing((e) => (e ? { ...e, error: r.message } : e));
      })();
    },
    onToggleHidden: (item) => {
      const body = hiddenToggle(item);
      void writeItem(
        item.slot,
        item.id,
        item.id,
        () => wardrobeApi.patchItem(item.id, body),
        body.hidden
          ? charactersCopy.status.hidden(item.name)
          : charactersCopy.status.shown(item.name),
      ).then((r) => {
        if (!r.done && r.message)
          setItemError({ slot: item.slot, rowId: item.id, message: r.message });
      });
    },
    onMove: (item, delta) => {
      if (!itemsData) return;
      const ids = moveId(
        itemsOf(itemsData, item.slot).map((i) => i.id),
        item.id,
        delta,
      );
      if (!ids) return;
      focusAfter.current = `${item.id}:${delta < 0 ? "up" : "down"}`;
      void writeItem(
        item.slot,
        null,
        item.id,
        () => wardrobeApi.reorderItems(item.slot, ids),
        charactersCopy.status.moved(item.name, ids.indexOf(item.id) + 1, ids.length),
      ).then((r) => {
        if (!r.done && r.message)
          setItemError({ slot: item.slot, rowId: null, message: r.message });
      });
    },
    onRetry: () => void reloadItems(),
  };

  const showRowError = (list: ListKey, rowId: string | null, message: string) =>
    setError({ list, rowId, message });

  const handlers: CharactersHandlers = {
    onSelect: (list, id) => setPicked((p) => ({ ...p, [list]: id })),
    onRenameStart: (list, row) => {
      setError(null);
      setItemEditing(null);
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
    <>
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
        items={{
          load: items,
          data: itemsData,
          selectedId: pickedItem?.id ?? null,
          error: itemError,
          editing: itemEditing,
          handlers: itemHandlers,
        }}
        preview={
          <CharacterPreview
            atlas={merged}
            atlasFailed={failed}
            sheet={sheet.status === "ready" ? null : sheet.status}
            sample={drawn}
            parts={sample?.parts ?? []}
            view={view}
            onViewChange={setView}
          />
        }
      />
      <ItemUploadDialog
        form={upload.form}
        error={upload.error}
        submitting={upload.submitting}
        busy={busy !== null}
        onClose={upload.close}
        onSubmit={() => void upload.submit()}
        onPick={(file) => void upload.pick(file)}
        onChange={upload.patch}
        worn={worn}
      />
    </>
  );
}
