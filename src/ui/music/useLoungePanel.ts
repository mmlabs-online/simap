"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MUSIC_LIMITS, type MusicStateDto } from "@/lib/music/types";
import { musicCopy } from "../copy/music";
import type { PointsMemberApi } from "../points/points-member-api";
import type { LoungeApi } from "./lounge-api";
import {
  createLoungeActions,
  IDLE_LOUNGE_UI,
  type LoungeActions,
  type LoungeUi,
} from "./lounge-actions";
import { costCheck, expectedPriceOf, uploadPrice } from "./lounge-cost";
import type { LoungeUploadEffects } from "./lounge-upload";
import type { MusicApi } from "./music-api";
import type { Refresh } from "./music-panel-actions";
import { useLoungeCost } from "./useLoungeCost";
import { useLoungeUpload } from "./useLoungeUpload";
import { useTrackLibrary } from "./useTrackLibrary";

/** React glue of the lounge panel: action state, the lazy library, the add-track search and focus after a remove. */
export function useLoungePanel(o: {
  loungeApi: LoungeApi;
  musicApi: MusicApi;
  pointsApi: PointsMemberApi;
  /** Checked in here: the prices and the balance load only then. */
  checkedInHere: boolean;
  roomId: string;
  state: MusicStateDto | null;
  refresh: Refresh;
  refreshPresence: () => void;
}) {
  const [ui, setUi] = useState<LoungeUi>(IDLE_LOUNGE_UI);
  const [query, setQuery] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [mineOpen, setMineOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [focusHeading, setFocusHeading] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [skipConfirm, setSkipConfirm] = useState<{ itemId: string; price: number } | null>(null);
  const library = useTrackLibrary(o.musicApi);
  const cost = useLoungeCost(o.pointsApi, o.checkedInHere);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const latest = useRef({
    refresh: o.refresh,
    reload: library.reload,
    refreshPresence: o.refreshPresence,
    reloadCost: cost.reload,
  });
  latest.current = {
    refresh: o.refresh,
    reload: library.reload,
    refreshPresence: o.refreshPresence,
    reloadCost: cost.reload,
  };
  const after = (e: LoungeUploadEffects) => {
    if (e.reloadLibrary) latest.current.reload();
    if (e.refreshPresence) latest.current.refreshPresence();
    if (e.reloadCost) latest.current.reloadCost();
    if (e.refresh) void latest.current.refresh();
    const saved = e.saved;
    if (!saved) return;
    setUploadOpen(false);
    upload.reset();
    setUi((u) => ({ ...u, error: null, announce: musicCopy.lounge.uploaded(saved.title) }));
    setFocusHeading(true);
  };
  const upload = useLoungeUpload({
    api: o.loungeApi,
    roomId: o.roomId,
    quota: library.memberQuota ?? null,
    full: (o.state?.queue.length ?? 0) >= MUSIC_LIMITS.loungeQueueMax,
    price: expectedPriceOf(cost.cost, uploadPrice),
    canPay: costCheck(cost.cost, uploadPrice).ok,
    after,
  });
  const actions: LoungeActions = useMemo(
    () =>
      createLoungeActions({
        api: o.loungeApi,
        removeTrack: (id) => o.musicApi.remove(id),
        refresh: () => latest.current.refresh(),
        reloadLibrary: () => latest.current.reload(),
        refreshPresence: () => latest.current.refreshPresence(),
        reloadCost: () => latest.current.reloadCost(),
        set: (p) => setUi((u) => ({ ...u, ...p })),
      }),
    [o.loungeApi, o.musicApi],
  );

  // After a remove the focused button is gone: move focus to the neighbour's Remove button or the heading.
  const { focus } = ui;
  useEffect(() => {
    if (!focus || !o.state || o.state.queue.some((i) => i.id === focus.removed)) return;
    const next = focus.next
      ? document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(focus.next)}"]`)
      : null;
    (next ?? headingRef.current)?.focus();
    setUi((u) => ({ ...u, focus: null }));
  }, [focus, o.state]);

  // After deleting an own upload: focus the next own row's Delete button, or the My uploads toggle when none is left.
  const { ownFocus } = ui;
  useEffect(() => {
    if (!ownFocus || library.tracks.some((t) => t.id === ownFocus.removed)) return;
    const next = ownFocus.next
      ? document.querySelector<HTMLElement>(`[data-own-track-id="${CSS.escape(ownFocus.next)}"]`)
      : null;
    (next ?? document.querySelector<HTMLElement>("[data-mine-toggle]"))?.focus();
    setUi((u) => ({ ...u, ownFocus: null }));
  }, [ownFocus, library.tracks]);

  // After an upload the form collapses: focus the queue heading once it is gone.
  useEffect(() => {
    if (!focusHeading) return;
    headingRef.current?.focus();
    setFocusHeading(false);
  }, [focusHeading]);

  // The skip confirm belongs to one head item and to prices that are shown: close it when either changes.
  const headId = o.state?.queue[0]?.id ?? null;
  const costOn = cost.cost.kind === "on";
  useEffect(() => {
    setSkipConfirm((c) => (c && (c.itemId !== headId || !costOn) ? null : c));
  }, [headId, costOn]);

  const toggleAdd = () => {
    if (upload.uploading) return;
    setAddOpen((v) => !v);
    setMineOpen(false);
    setUploadOpen(false);
    setConfirmId(null);
    setSkipConfirm(null);
    library.load();
  };
  const toggleMine = () => {
    if (upload.uploading) return;
    setMineOpen((v) => !v);
    setAddOpen(false);
    setUploadOpen(false);
    setConfirmId(null);
    setSkipConfirm(null);
    library.load();
  };

  const toggleUpload = () => {
    if (upload.uploading) return;
    setUploadOpen((v) => !v);
    setAddOpen(false);
    setMineOpen(false);
    setConfirmId(null);
    setSkipConfirm(null);
    library.load();
  };

  return {
    ui,
    actions,
    library,
    query,
    setQuery,
    addOpen,
    toggleAdd,
    mineOpen,
    toggleMine,
    uploadOpen,
    toggleUpload,
    upload,
    confirmId,
    setConfirmId,
    cost: cost.cost,
    reloadCost: cost.reload,
    skipConfirm,
    setSkipConfirm,
    headingRef,
  };
}
