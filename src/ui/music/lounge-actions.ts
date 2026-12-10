import { focusAfterRemove } from "@/lib/music/panel";
import type { MusicStateDto } from "@/lib/music/types";
import { apiErrorMessage } from "../copy/api";
import { musicCopy } from "../copy/music";
import type { LoungeApi } from "./lounge-api";
import { loungeOutcome, requestIdFor, type RequestRef } from "./lounge-cost";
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
  /** Reload the prices and the balance (after a charge, a refused charge or an unknown outcome). */
  reloadCost: () => void;
  set: (patch: Partial<LoungeUi>) => void;
  /** New request ids (default `crypto.randomUUID`). */
  newId?: () => string;
}) {
  let busy = false;
  let addRef: RequestRef | null = null;
  const newId = o.newId ?? (() => crypto.randomUUID());
  /** Refusals after which the shown price or balance is stale. */
  const COST_CODES = new Set(["price_changed", "not_enough_points", "not_allowed"]);

  const message = (code: string, own: string) =>
    code === "not_allowed" ? own : (copy.errors[code] ?? apiErrorMessage(code));

  const run = async <V>(
    call: () => Promise<{ ok: true; value?: V } | { ok: false; code: string }>,
    ok: {
      announce: string | ((value: V | undefined) => string);
      focus?: LoungeUi["focus"];
      ownFocus?: LoungeUi["ownFocus"];
      reloadLibrary?: boolean;
      /** A priced action: the cost is reloaded after it. */
      priced?: boolean;
    },
    notAllowed: string,
  ) => {
    if (busy) return;
    busy = true;
    o.set({ busy: true, error: null, announce: "", focus: null, ownFocus: null });
    const r = await call();
    busy = false;
    if (ok.priced && (r.ok || COST_CODES.has(r.code) || loungeOutcome(r) === "unknown")) {
      o.reloadCost();
    }
    if (r.ok) {
      if (ok.reloadLibrary) o.reloadLibrary();
      o.set({
        busy: false,
        error: null,
        announce: typeof ok.announce === "function" ? ok.announce(r.value) : ok.announce,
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
    /** The request id is kept per track while the outcome is unknown, so a retry replays the first write (D168). */
    add: (roomId: string, track: { id: string; title: string }, expectedPrice: number | null) =>
      run(
        async () => {
          const ref = (addRef = requestIdFor(addRef, track.id, newId));
          const r = await o.api.add(roomId, track.id, { requestId: ref.id, expectedPrice });
          if (loungeOutcome(r) !== "unknown" && addRef === ref) addRef = null;
          return r;
        },
        { announce: copy.added(track.title), priced: true },
        copy.addNotAllowed,
      ),
    /** Skip the playing item. The price the member saw (0 included) is sent while points are on; the server ignores it for one's own item. */
    skip: (
      roomId: string,
      item: { id: string; title: string },
      s: { own: boolean; expectedPrice: number | null },
    ) =>
      run(
        async () => {
          const r = await o.api.skip(
            roomId,
            item.id,
            s.expectedPrice !== null ? { expectedPrice: s.expectedPrice } : {},
          );
          return r.ok ? { ok: true as const, value: r.value.skipped } : r;
        },
        {
          announce: (skipped) => (skipped ? copy.skipped(item.title) : copy.skipStale),
          focus: { removed: item.id, next: null },
          priced: true,
        },
        copy.skipNotAllowed,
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
