import { foldText } from "@/lib/search/fold";

export type QueueMatch<T> = { item: T; index: number };

type Searchable = { track: { title: string; artist: string | null } };

/** Filters queue items by title or artist (case, diacritic and NFC insensitive); `index` is the real 0-based queue position. */
export function filterQueue<T extends Searchable>(
  items: readonly T[],
  query: string,
): QueueMatch<T>[] {
  const q = foldText(query.trim());
  const all = items.map((item, index) => ({ item, index }));
  if (q === "") return all;
  return all.filter(
    ({ item }) =>
      foldText(item.track.title).includes(q) ||
      (item.track.artist !== null && foldText(item.track.artist).includes(q)),
  );
}
