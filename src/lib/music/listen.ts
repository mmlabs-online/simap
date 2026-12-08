export const MUSIC_LISTEN_KEY = "simap.music-listening";

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem" | "removeItem">;

/** Reads the per-browser mute choice (PRE-13, D173). Off unless the key is "1"; any storage failure means off. */
export function readListening(getStorage: () => ReadStorage): boolean {
  try {
    return getStorage().getItem(MUSIC_LISTEN_KEY) === "1";
  } catch {
    return false;
  }
}

/** Stores the choice ("1" = on, key removed = off); blocked storage is ignored (the choice then lasts for this page only). */
export function writeListening(getStorage: () => WriteStorage, on: boolean): void {
  try {
    if (on) getStorage().setItem(MUSIC_LISTEN_KEY, "1");
    else getStorage().removeItem(MUSIC_LISTEN_KEY);
  } catch {
    // Storage blocked: nothing to do.
  }
}

export type ListenView = "off" | "needs-gesture" | "on";

/** Listening on without a user gesture yet waits for the first click or key (browser autoplay rules). */
export function listenView(i: { on: boolean; unlocked: boolean }): ListenView {
  if (!i.on) return "off";
  return i.unlocked ? "on" : "needs-gesture";
}
