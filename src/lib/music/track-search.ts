import { foldText } from "@/lib/search/fold";

/**
 * Tracks matching `query` in title or artist (case and diacritics ignored), in input order. Hidden tracks and
 * `excludeIds` are dropped; an empty or blank query keeps every remaining track.
 */
export function searchTracks<
  T extends { id: string; title: string; artist: string | null; hidden?: boolean },
>(
  tracks: readonly T[],
  query: string,
  excludeIds: ReadonlySet<string> | readonly string[] = [],
): T[] {
  const skip = excludeIds instanceof Set ? excludeIds : new Set(excludeIds as readonly string[]);
  const q = foldText(query.trim());
  return tracks.filter((t) => {
    if (t.hidden || skip.has(t.id)) return false;
    if (q === "") return true;
    return foldText(t.title).includes(q) || (t.artist !== null && foldText(t.artist).includes(q));
  });
}
