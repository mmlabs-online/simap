import { MUSIC_LIMITS, type LoungeItemDto, type MusicStateDto } from "./types";

export type LoungeView = {
  /** The head item while the lounge plays, else null. */
  playing: LoungeItemDto | null;
  /** The queue in server order, head first. */
  items: LoungeItemDto[];
  /** Display gates only: the server enforces both. */
  canAdd: boolean;
  canRemove: boolean;
  full: boolean;
  queuedTrackIds: string[];
};

/** What the lounge panel shows for a state and the viewer (PRE-15). */
export function loungeView(
  state: MusicStateDto,
  who: { checkedInHere: boolean; isAdmin: boolean },
): LoungeView {
  const items = state.queue;
  return {
    playing: state.status === "playing" ? (items[0] ?? null) : null,
    items,
    canAdd: who.checkedInHere,
    canRemove: who.isAdmin,
    full: items.length >= MUSIC_LIMITS.loungeQueueMax,
    queuedTrackIds: items.map((i) => i.track.id),
  };
}

/** The viewer's own tracks of a library list (`mine` is set by the server; a missing flag is not mine). */
export const ownTracks = <T extends { mine?: boolean }>(tracks: readonly T[]): T[] =>
  tracks.filter((t) => t.mine === true);
