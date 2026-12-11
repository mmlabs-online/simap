import { MUSIC_LIMITS, type MusicStateDto } from "@/lib/music/types";

/** A copy of `ids` with the entry at `from` moved to `to`. Out-of-range or same indexes return an unchanged copy. */
export function moveEntry(ids: readonly string[], from: number, to: number): string[] {
  const out = [...ids];
  const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i < ids.length;
  if (!inRange(from) || !inRange(to) || from === to) return out;
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item!);
  return out;
}

/** The entry to focus once `removedId` is gone: the next neighbour, else the previous, else null. */
export function focusAfterRemove(ids: readonly string[], removedId: string): string | null {
  const i = ids.indexOf(removedId);
  if (i < 0) return null;
  return ids[i + 1] ?? ids[i - 1] ?? null;
}

export type PanelControls = {
  /** What the toggle does when pressed. */
  toggle: "play" | "pause";
  canSkip: boolean;
  /** The playlist holds the maximum number of entries. */
  full: boolean;
  currentId: string | null;
};

/** The Admin control state for a room music state (PRE-14). */
export function panelControls(state: MusicStateDto): PanelControls {
  return {
    toggle: state.status === "playing" ? "pause" : "play",
    canSkip: state.track !== null,
    full: state.playlist.length >= MUSIC_LIMITS.playlistMax,
    currentId: state.track?.id ?? null,
  };
}
