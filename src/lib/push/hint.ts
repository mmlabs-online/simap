import type { PushStatus } from "@/lib/push/opt-in";

export const PUSH_HINT_KEY = "simap.push-hint-dismissed";

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem">;

/** Reads the per-browser flag. The storage getter runs inside the try because touching `localStorage` can throw; any failure means "not dismissed". */
export function readHintDismissed(getStorage: () => ReadStorage): boolean {
  try {
    return getStorage().getItem(PUSH_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

/** Stores the flag; blocked storage is ignored (the hint then hides for this page only). */
export function writeHintDismissed(getStorage: () => WriteStorage): void {
  try {
    getStorage().setItem(PUSH_HINT_KEY, "1");
  } catch {
    // Storage blocked: nothing to do.
  }
}

/** The chat hint shows only while push is off for this browser and the member has not dismissed it. */
export function showPushHint(i: { status: PushStatus; dismissed: boolean | null }): boolean {
  return i.status === "off" && i.dismissed === false;
}
