"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApiFetch } from "../auth/api-fetch-context";
import { usePointsGate } from "../points/points-gate";
import { createPointsMemberApi } from "../points/points-member-api";
import { submitOutcome } from "../points/request-id";
import { useAtlas } from "../roomlayout/useAtlas";
import { useWornSheets } from "../roomlayout/useWornSheets";
import { createPixelLookApi, type PixelLookResult } from "./pixel-look-api";
import {
  afterReset,
  afterSave,
  choose,
  discard,
  chooseOffered,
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
  withShop,
  type PixelLookKey,
} from "./pixel-look-state";
import {
  balanceLoaded,
  ownedLoaded,
  settleUnlock,
  shopGate,
  unlockCheck,
  unlockRequestId,
  type RequestRef,
} from "./wardrobe-shop-state";

/** The pixel character draft, its `/api/me/look` calls and the org's lists. Inert while `memberId` is null. */
export function usePixelLook(memberId: string | null) {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createPixelLookApi(apiFetch), [apiFetch]);
  const pointsApi = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const gate = usePointsGate();
  const markOff = gate.markOff;
  const atlas = useAtlas();
  const [state, setState] = useState<PickerState>(() => initialPicker(memberId ?? ""));
  const refs = useMemo(() => pickerSheetRefs(state), [state.dtos, state.saved, state.shop.owned]); // eslint-disable-line react-hooks/exhaustive-deps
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

  // Newer owned and balance loads make older replies stale, like the lists below.
  const ownedGeneration = useRef(0);
  const loadOwned = useCallback(async () => {
    const generation = ++ownedGeneration.current;
    const r = await pointsApi.ownedItems();
    if (!mounted.current || generation !== ownedGeneration.current) return;
    setState((s) => withShop(s, ownedLoaded(s.shop, r)));
  }, [pointsApi]);
  const balanceGeneration = useRef(0);
  const loadBalance = useCallback(async () => {
    const generation = ++balanceGeneration.current;
    const r = await pointsApi.me();
    if (!mounted.current || generation !== balanceGeneration.current) return;
    const off = r.ok ? false : r.code === "points_off";
    setState((s) => withShop(s, balanceLoaded(s.shop, r).shop));
    if (off) markOff();
  }, [pointsApi, markOff]);

  // A newer list load makes an older reply stale (Try again, the reload after `not_allowed`).
  const listsGeneration = useRef(0);
  const loadLists = useCallback(async () => {
    const generation = ++listsGeneration.current;
    void loadOwned();
    const [options, items] = await Promise.all([api.loadOptions(), api.loadItems()]);
    if (!mounted.current || generation !== listsGeneration.current) return;
    const r: PixelLookResult<PickerDtos> = !options.ok
      ? options
      : !items.ok
        ? items
        : { ok: true, value: { options: options.value, items: items.value } };
    setState((s) => optionsLoaded(s, r));
  }, [api, loadOwned]);

  useEffect(() => {
    if (memberId === null) return;
    void api.get().then((r) => {
      if (mounted.current) setState((s) => loaded(s, r));
    });
    void loadLists();
  }, [api, memberId, loadLists]);

  // Never ask for the balance while points are off (it answers 409); hiding is UX only, the server decides.
  const on = gate.on;
  useEffect(() => {
    if (memberId === null) return;
    setState((s) => withShop(s, shopGate(s.shop, on)));
    if (on) void loadBalance();
  }, [on, memberId, loadBalance]);

  const requestRef = useRef<RequestRef | null>(null);
  const unlocking = useRef(false);
  const priced = (id: string | null) => {
    if (id === null || !state.dtos) return null;
    const row = Object.values(state.dtos.items.items)
      .flat()
      .find((i) => i.id === id);
    return row && row.price !== null ? { id: row.id, name: row.name, price: row.price } : null;
  };
  const confirmItem = priced(state.shop.confirm);

  const confirmUnlock = async () => {
    const s = stateRef.current;
    const item = priced(s.shop.confirm);
    if (!item || unlocking.current || !unlockCheck(s.shop, item.price).ok) return;
    unlocking.current = true;
    setState((p) => ({ ...p, shop: { ...p.shop, unlocking: true, dialogError: null } }));
    const ref = unlockRequestId(requestRef.current, item.id, () => crypto.randomUUID());
    requestRef.current = ref;
    const r = await pointsApi.unlockItem(item.id, ref.id, item.price);
    unlocking.current = false;
    // D168: an unknown outcome keeps the id so a retry replays the first write.
    if (submitOutcome(r) !== "unknown") requestRef.current = null;
    if (!mounted.current) return;
    const { effects } = settleUnlock(stateRef.current.shop, item, r);
    setState((p) => {
      const next = withShop(p, settleUnlock(p.shop, item, r).shop);
      return effects.select ? chooseOffered(next, item.id) : next;
    });
    if (effects.markOff) markOff();
    if (effects.reloadOwned) void loadOwned();
    if (effects.reloadBalance) void loadBalance();
    if (effects.reloadLists) void loadLists();
  };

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
    confirmItem,
    shop: {
      openUnlock: (id: string) =>
        setState((s) =>
          s.shop.unlocking
            ? s
            : { ...s, shop: { ...s.shop, confirm: id, dialogError: null, notice: null } },
        ),
      closeUnlock: () =>
        setState((s) =>
          s.shop.unlocking ? s : { ...s, shop: { ...s.shop, confirm: null, dialogError: null } },
        ),
      confirmUnlock,
      retry: () => {
        void loadOwned();
        if (on) void loadBalance();
      },
    },
    resetDraft: () => setState((s) => resetDraft(s)),
    discard: () => setState((s) => discard(s)),
    persist,
  };
}
