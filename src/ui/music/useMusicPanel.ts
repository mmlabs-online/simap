"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { focusAfterRemove } from "@/lib/music/panel";
import type { MusicStateDto } from "@/lib/music/types";
import type { JukeboxApi } from "./jukebox-api";
import type { MusicApi } from "./music-api";
import {
  createMusicPanelActions,
  IDLE_PANEL_UI,
  type MusicPanelActions,
  type Refresh,
  type PanelUi,
} from "./music-panel-actions";
import { useTrackLibrary } from "./useTrackLibrary";

/** React glue of the jukebox panel: action state, the lazy library, the add-track search and focus after a remove. */
export function useMusicPanel(o: {
  jukeboxApi: JukeboxApi;
  musicApi: MusicApi;
  roomId: string;
  state: MusicStateDto | null;
  refresh: Refresh;
}) {
  const [ui, setUi] = useState<PanelUi>(IDLE_PANEL_UI);
  const [query, setQuery] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const library = useTrackLibrary(o.musicApi);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pending = useRef<{ removed: string; next: string | null } | null>(null);

  const latest = useRef({ refresh: o.refresh, reload: library.reload });
  latest.current = { refresh: o.refresh, reload: library.reload };
  const actions: MusicPanelActions = useMemo(
    () =>
      createMusicPanelActions({
        api: o.jukeboxApi,
        roomId: o.roomId,
        refresh: () => latest.current.refresh(),
        reloadLibrary: () => latest.current.reload(),
        set: (p) => setUi((u) => ({ ...u, ...p })),
      }),
    [o.jukeboxApi, o.roomId],
  );

  const remove = (state: MusicStateDto, trackId: string) => {
    const ids = state.playlist.map((t) => t.id);
    pending.current = { removed: trackId, next: focusAfterRemove(ids, trackId) };
    return actions.remove(state, trackId);
  };

  // After a remove the focused button is gone: move focus to the neighbour's Remove button or the heading.
  useEffect(() => {
    const p = pending.current;
    if (!p || !o.state || o.state.playlist.some((t) => t.id === p.removed)) return;
    pending.current = null;
    const next = p.next
      ? document.querySelector<HTMLElement>(`[data-remove-track="${CSS.escape(p.next)}"]`)
      : null;
    (next ?? headingRef.current)?.focus();
  }, [o.state]);

  const toggleAdd = () => {
    setAddOpen((v) => !v);
    library.load();
  };

  return { ui, actions, remove, library, query, setQuery, addOpen, toggleAdd, headingRef };
}
