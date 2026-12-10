"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { MusicStateDto } from "@/lib/music/types";
import type { LoungeApi } from "./lounge-api";
import {
  createLoungeActions,
  IDLE_LOUNGE_UI,
  type LoungeActions,
  type LoungeUi,
} from "./lounge-actions";
import type { MusicApi } from "./music-api";
import type { Refresh } from "./music-panel-actions";
import { useTrackLibrary } from "./useTrackLibrary";

/** React glue of the lounge panel: action state, the lazy library, the add-track search and focus after a remove. */
export function useLoungePanel(o: {
  loungeApi: LoungeApi;
  musicApi: MusicApi;
  roomId: string;
  state: MusicStateDto | null;
  refresh: Refresh;
  refreshPresence: () => void;
}) {
  const [ui, setUi] = useState<LoungeUi>(IDLE_LOUNGE_UI);
  const [query, setQuery] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [mineOpen, setMineOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const library = useTrackLibrary(o.musicApi);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const latest = useRef({
    refresh: o.refresh,
    reload: library.reload,
    refreshPresence: o.refreshPresence,
  });
  latest.current = {
    refresh: o.refresh,
    reload: library.reload,
    refreshPresence: o.refreshPresence,
  };
  const actions: LoungeActions = useMemo(
    () =>
      createLoungeActions({
        api: o.loungeApi,
        removeTrack: (id) => o.musicApi.remove(id),
        refresh: () => latest.current.refresh(),
        reloadLibrary: () => latest.current.reload(),
        refreshPresence: () => latest.current.refreshPresence(),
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

  const toggleAdd = () => {
    setAddOpen((v) => !v);
    setMineOpen(false);
    setConfirmId(null);
    library.load();
  };
  const toggleMine = () => {
    setMineOpen((v) => !v);
    setAddOpen(false);
    setConfirmId(null);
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
    confirmId,
    setConfirmId,
    headingRef,
  };
}
