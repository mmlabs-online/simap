const PREFIX = "simap.cookie-celebrated:";
const PROBE_KEY = `${PREFIX}probe`;
const MAX_ID = 64;

type MarkerStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Marker kinds mirror `CelebrationMarker` in `celebration.ts`. */
export type StoredMarker = { kind: "unavailable" } | { kind: "none" } | { kind: "id"; id: string };

/** One marker per (account sub, org id) in browser storage (PTS-14). Only the opaque id of the newest handled history row is stored. */
export const celebrationMarkerKey = (sub: string, orgId: string): string =>
  `${PREFIX}${sub.toLowerCase()}:${orgId.toLowerCase()}`;

/** Reads the marker. The getter runs inside the try; a write probe tells apart "no marker" from storage that cannot be used. */
export function readCelebrationMarker(
  getStorage: () => MarkerStorage,
  sub: string,
  orgId: string,
): StoredMarker {
  try {
    const s = getStorage();
    s.setItem(PROBE_KEY, "1");
    s.removeItem(PROBE_KEY);
    const v = s.getItem(celebrationMarkerKey(sub, orgId));
    if (v === null) return { kind: "none" };
    return v.length >= 1 && v.length <= MAX_ID ? { kind: "id", id: v } : { kind: "none" };
  } catch {
    return { kind: "unavailable" };
  }
}

/** True when the marker was stored; false when browser storage is blocked. */
export function writeCelebrationMarker(
  getStorage: () => Pick<Storage, "setItem">,
  sub: string,
  orgId: string,
  id: string,
): boolean {
  try {
    getStorage().setItem(celebrationMarkerKey(sub, orgId), id);
    return true;
  } catch {
    return false;
  }
}
