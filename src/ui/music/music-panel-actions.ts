import { moveEntry } from "@/lib/music/panel";
import type { MusicStateDto } from "@/lib/music/types";
import { apiErrorMessage } from "../copy/api";
import { musicCopy } from "../copy/music";
import type { JukeboxApi } from "./jukebox-api";

const copy = musicCopy.panel;

/** What the panel shows about the last action. */
export type PanelUi = {
  busy: boolean;
  error: string | null;
  notice: string | null;
  announce: string;
};
export type Refresh = () => void | Promise<void>;
export const IDLE_PANEL_UI: PanelUi = { busy: false, error: null, notice: null, announce: "" };

/**
 * The Admin actions of the jukebox panel without React. Each takes the state the Admin sees at click time (so skip
 * and pick name the track they saw, PRE-14), runs one call at a time, shows the refusal as text and always refreshes.
 */
export function createMusicPanelActions(o: {
  api: JukeboxApi;
  roomId: string;
  refresh: Refresh;
  reloadLibrary: () => void;
  set: (patch: Partial<PanelUi>) => void;
}) {
  let busy = false;

  const run = async (call: () => ReturnType<JukeboxApi["play"]>, announce = "") => {
    if (busy) return;
    busy = true;
    o.set({ busy: true, error: null, notice: null, announce: "" });
    const r = await call();
    busy = false;
    if (r.ok) {
      o.set({ busy: false, error: null, announce });
    } else {
      if (r.code === "track_hidden") o.reloadLibrary();
      o.set({ busy: false, error: copy.errors[r.code] ?? apiErrorMessage(r.code) });
    }
    await o.refresh();
  };

  const ids = (s: MusicStateDto) => s.playlist.map((t) => t.id);

  return {
    toggle: (s: MusicStateDto) =>
      run(() => (s.status === "playing" ? o.api.pause(o.roomId) : o.api.play(o.roomId))),
    skip: async (s: MusicStateDto) => {
      if (!s.track) return;
      const id = s.track.id;
      await run(() => o.api.skip(o.roomId, id));
    },
    pick: (s: MusicStateDto, trackId: string) =>
      run(() => o.api.pick(o.roomId, s.track?.id ?? null, trackId)),
    add: async (s: MusicStateDto, trackId: string) => {
      if (busy) return;
      if (ids(s).includes(trackId)) {
        o.set({ error: null, notice: copy.alreadyInPlaylist });
        return;
      }
      await run(() => o.api.add(o.roomId, trackId));
    },
    remove: (_s: MusicStateDto, trackId: string) => run(() => o.api.remove(o.roomId, trackId)),
    move: async (s: MusicStateDto, index: number, delta: number) => {
      const to = index + delta;
      const entry = s.playlist[index];
      if (!entry || to < 0 || to >= s.playlist.length) return;
      const order = moveEntry(ids(s), index, to);
      await run(
        () => o.api.reorder(o.roomId, order),
        copy.moved(entry.title, to + 1, s.playlist.length),
      );
    },
  };
}

export type MusicPanelActions = ReturnType<typeof createMusicPanelActions>;
