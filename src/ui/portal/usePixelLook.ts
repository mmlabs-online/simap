"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { useAtlas } from "../roomlayout/useAtlas";
import { useWornSheets } from "../roomlayout/useWornSheets";
import { createPixelLookApi, type PixelLookResult } from "./pixel-look-api";
import {
  afterReset,
  afterSave,
  choose,
  discard,
  initialPicker,
  loaded,
  lookSaveAction,
  optionsLoaded,
  pickerSheetRefs,
  resetDraft,
  retryOptions,
  startBusy,
  type PickerDtos,
  type PickerState,
  type PixelLookKey,
} from "./pixel-look-state";

/** The pixel character draft, its `/api/me/look` calls and the org's lists. Inert while `memberId` is null. */
export function usePixelLook(memberId: string | null) {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createPixelLookApi(apiFetch), [apiFetch]);
  const atlas = useAtlas();
  const [state, setState] = useState<PickerState>(() => initialPicker(memberId ?? ""));
  const refs = useMemo(() => pickerSheetRefs(state), [state.dtos, state.saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const drawn = useWornSheets(atlas.atlas, refs);
  const stateRef = useRef(state);
  stateRef.current = state;
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // A newer list load makes an older reply stale (Try again, the reload after `not_allowed`).
  const listsGeneration = useRef(0);
  const loadLists = useCallback(async () => {
    const generation = ++listsGeneration.current;
    const [options, items] = await Promise.all([api.loadOptions(), api.loadItems()]);
    if (!mounted.current || generation !== listsGeneration.current) return;
    const r: PixelLookResult<PickerDtos> = !options.ok
      ? options
      : !items.ok
        ? items
        : { ok: true, value: { options: options.value, items: items.value } };
    setState((s) => optionsLoaded(s, r));
  }, [api]);

  useEffect(() => {
    if (memberId === null) return;
    void api.get().then((r) => {
      if (mounted.current) setState((s) => loaded(s, r));
    });
    void loadLists();
  }, [api, memberId, loadLists]);

  const reloadOptions = state.reloadOptions;
  useEffect(() => {
    if (reloadOptions) void loadLists();
  }, [reloadOptions, loadLists]);

  /** Sends the pending change; resolves to the error text, or null on success or when nothing is pending. */
  const persist = async (): Promise<string | null> => {
    const current = stateRef.current;
    const action = memberId === null ? null : lookSaveAction(current);
    if (action === null) return null;
    const busy = action === "save" ? "save" : "reset";
    setState(startBusy(current, busy));
    if (action === "save") {
      const r = await api.save(current.draft!);
      const next = afterSave(startBusy(current, busy), r);
      if (mounted.current) setState((s) => afterSave(s, r));
      return r.ok ? null : (next.notice?.text ?? null);
    }
    const r = await api.reset();
    const next = afterReset(startBusy(current, busy), r);
    if (mounted.current) setState((s) => afterReset(s, r));
    return r.ok ? null : (next.notice?.text ?? null);
  };

  return {
    state,
    atlas: drawn,
    atlasFailed: atlas.failed,
    choose: (key: PixelLookKey, id: string | null) => setState((s) => choose(s, key, id)),
    retryOptions: () => {
      setState((s) => retryOptions(s));
      void loadLists();
    },
    resetDraft: () => setState((s) => resetDraft(s)),
    discard: () => setState((s) => discard(s)),
    persist,
  };
}
