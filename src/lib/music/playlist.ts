import { MUSIC_LIMITS } from "@/lib/music/types";

export type PlaylistEdit =
  | { kind: "add"; trackId: string }
  | { kind: "remove"; trackId: string }
  | { kind: "reorder"; trackIds: string[] };

export type PlaylistPlan =
  | { kind: "noop" }
  | { kind: "refuse"; code: "playlist_full" | "playlist_changed" }
  | { kind: "add"; position: number }
  | { kind: "remove" }
  | { kind: "reorder"; trackIds: string[] };

/**
 * What an edit does to the current playlist (PRE-14). Repeats are no-ops so a re-sent edit is safe (R7): a duplicate
 * add (checked before the cap), an absent remove, the same order. A reorder must name exactly the current entries.
 */
export function planEdit(current: string[], e: PlaylistEdit): PlaylistPlan {
  switch (e.kind) {
    case "add":
      if (current.includes(e.trackId)) return { kind: "noop" };
      if (current.length >= MUSIC_LIMITS.playlistMax) {
        return { kind: "refuse", code: "playlist_full" };
      }
      return { kind: "add", position: current.length };
    case "remove":
      return current.includes(e.trackId) ? { kind: "remove" } : { kind: "noop" };
    case "reorder": {
      const have = new Set(current);
      const same =
        e.trackIds.length === current.length &&
        new Set(e.trackIds).size === e.trackIds.length &&
        e.trackIds.every((id) => have.has(id));
      if (!same) return { kind: "refuse", code: "playlist_changed" };
      if (e.trackIds.every((id, i) => id === current[i])) return { kind: "noop" };
      return { kind: "reorder", trackIds: e.trackIds };
    }
  }
}
