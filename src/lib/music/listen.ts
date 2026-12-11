import type { IconName } from "@/lib/icons";

export const MUSIC_VOLUME_KEY = "simap.music-volume";
/** The former on/off key (D173); read once and migrated to the volume key. */
export const LEGACY_LISTEN_KEY = "simap.music-listening";
export const VOLUME_STEP = 5;
/** The level a browser with the former "on" choice starts at, and the mute button's fallback. */
export const RESUME_VOLUME = 50;

type VolumeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function clampVolume(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

/** A stored volume: 1 to 3 digits, clamped to 0..100; anything else is null. */
export function parseVolume(raw: string | null): number | null {
  if (raw === null || !/^\d{1,3}$/.test(raw)) return null;
  return clampVolume(Number(raw));
}

/**
 * Reads the per-browser volume (PRE-13, D175). 0 (off) on a first visit or any storage failure. A browser with only the
 * former "on" key starts at RESUME_VOLUME and is migrated to the new key.
 */
export function loadVolume(getStorage: () => VolumeStorage): number {
  try {
    const st = getStorage();
    const raw = st.getItem(MUSIC_VOLUME_KEY);
    if (raw !== null) return parseVolume(raw) ?? 0;
    if (st.getItem(LEGACY_LISTEN_KEY) !== "1") return 0;
    try {
      st.setItem(MUSIC_VOLUME_KEY, String(RESUME_VOLUME));
      st.removeItem(LEGACY_LISTEN_KEY);
    } catch {
      // Storage blocked: the choice lasts for this page only.
    }
    return RESUME_VOLUME;
  } catch {
    return 0;
  }
}

/** Stores the volume ("0" is written explicitly); blocked storage is ignored (the level then lasts for this page only). */
export function writeVolume(getStorage: () => Pick<Storage, "setItem">, v: number): void {
  try {
    getStorage().setItem(MUSIC_VOLUME_KEY, String(clampVolume(v)));
  } catch {
    // Storage blocked: nothing to do.
  }
}

/** The 0..1 gain of a slider value (linear). */
export function volumeGain(v: number): number {
  return clampVolume(v) / 100;
}

/** The speaker icon by shape (D98): off at 0, down below 50, up from 50. */
export function volumeIcon(v: number): IconName {
  const c = clampVolume(v);
  if (c === 0) return "volume_off";
  return c < 50 ? "volume_down" : "volume_up";
}

/** The mute button: above 0 goes to 0, at 0 restores the last level above 0 (else RESUME_VOLUME). */
export function toggledVolume(volume: number, last: number | null | undefined): number {
  if (volume > 0) return 0;
  return last != null && last > 0 ? last : RESUME_VOLUME;
}

export type ListenView = "off" | "needs-gesture" | "on";

/** Listening on without a user gesture yet waits for the first click or key (browser autoplay rules). */
export function listenView(i: { on: boolean; unlocked: boolean }): ListenView {
  if (!i.on) return "off";
  return i.unlocked ? "on" : "needs-gesture";
}
