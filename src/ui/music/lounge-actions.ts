import { focusAfterRemove } from "@/lib/music/panel";
import type { MusicStateDto } from "@/lib/music/types";
import { apiErrorMessage } from "../copy/api";
import { musicCopy } from "../copy/music";
import type { LoungeApi } from "./lounge-api";
import type { Refresh } from "./music-panel-actions";

const copy = musicCopy.lounge;

/** What the lounge panel shows about the last action. `focus` names the item whose Remove button gets focus next. */
export type LoungeUi = {
  busy: boolean;
  error: string | null;
  announce: string;
  focus: { removed: string; next: string | null } | null;
  /** After deleting an own upload: the track gone from My uploads and the own track whose Delete button gets focus next. */
  ownFocus: { removed: string; next: string | null } | null;
};
export const IDLE_LOUNGE_UI: LoungeUi = {
  busy: false,
  error: null,
  announce: "",
  focus: null,
  ownFocus: null,
};

/**
 * The queue actions of the lounge panel without React. One call at a time; a refusal shows as text; the state is always
 * refreshed afterwards (the panel reads the shared snapshot, it keeps no copy of the queue).
 */
export function createLoungeActions(o: {
  api: LoungeApi;
  /** `musicApi.remove`: deletes a library track (the server allows the uploader or an Admin). */
  removeTrack: (id: string) => Promise<{ ok: true } | { ok: false; code: string }>;
  refresh: Refresh;
  reloadLibrary: () => void;
  refreshPresence: () => void;
  set: (patch: Partial<LoungeUi>) => void;
}) {
  let busy = false;

  const message = (code: string, own: string) =>
    code === "not_allowed" ? own : (copy.errors[code] ?? apiErrorMessage(code));

  const run = async (
    call: () => Promise<{ ok: true } | { ok: false; code: string }>,
    ok: {
      announce: string;
      focus?: LoungeUi["focus"];
      ownFocus?: LoungeUi["ownFocus"];
      reloadLibrary?: boolean;
    },
    notAllowed: string,
  ) => {
    if (busy) return;
    busy = true;
    o.set({ busy: true, error: null, announce: "", focus: null, ownFocus: null });
    const r = await call();
    busy = false;
    if (r.ok) {
      if (ok.reloadLibrary) o.reloadLibrary();
      o.set({
        busy: false,
        error: null,
        announce: ok.announce,
        focus: ok.focus ?? null,
        ownFocus: ok.ownFocus ?? null,
      });
    } else {
      if (r.code === "track_hidden" || r.code === "not_found") o.reloadLibrary();
      if (r.code === "not_checked_in" || r.code === "not_checked_in_here") o.refreshPresence();
      o.set({ busy: false, error: message(r.code, notAllowed) });
    }
    await o.refresh();
  };

  return {
    add: (roomId: string, track: { id: string; title: string }) =>
      run(
        () => o.api.add(roomId, track.id),
        { announce: copy.added(track.title) },
        copy.addNotAllowed,
      ),
    remove: (roomId: string, state: MusicStateDto, itemId: string) => {
      const item = state.queue.find((i) => i.id === itemId);
      const next = focusAfterRemove(
        state.queue.map((i) => i.id),
        itemId,
      );
      return run(
        () => o.api.remove(roomId, itemId),
        {
          announce: copy.removed(item?.track.title ?? ""),
          focus: { removed: itemId, next },
        },
        copy.removeNotAllowed,
      );
    },
    /** Delete my upload; `ownIds` are the ids in My uploads in order, to place focus afterwards. */
    deleteOwn: (track: { id: string; title: string }, ownIds: readonly string[]) =>
      run(
        () => o.removeTrack(track.id),
        {
          announce: copy.deleted(track.title),
          ownFocus: { removed: track.id, next: focusAfterRemove(ownIds, track.id) },
          reloadLibrary: true,
        },
        copy.deleteNotAllowed,
      ),
  };
}

export type LoungeActions = ReturnType<typeof createLoungeActions>;
