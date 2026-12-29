/** Hold to play (GAM-21), remembered by this browser. Pure code. */

export const TUG_HOLD_KEY = "simap.tug.hold";

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem">;

/** The storage getter runs inside the try because touching `localStorage` can throw; any failure means off. */
export function readHoldPref(getStorage: () => ReadStorage): boolean {
  try {
    return getStorage().getItem(TUG_HOLD_KEY) === "1";
  } catch {
    return false;
  }
}

/** Blocked or full storage is ignored: the choice then lasts for this page only. */
export function writeHoldPref(getStorage: () => WriteStorage, on: boolean): void {
  try {
    getStorage().setItem(TUG_HOLD_KEY, on ? "1" : "0");
  } catch {
    // Storage blocked: nothing to do.
  }
}
