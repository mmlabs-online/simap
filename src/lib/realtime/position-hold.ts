import type { RoomPositionDto } from "@/lib/realtime/positions";

/**
 * Keeps the last entry of a member whose entry disappeared while the member is still in the room's presence (GAME-035).
 * A cleared position of a member who is leaving looks the same as one that is about to be followed by a check-out: the
 * character must not jump to its seat and then walk out from it. The hold ends when the member leaves presence
 * (the walk-out starts from the held tile), a new entry arrives, or a presence answer requested after the clear has
 * arrived and still shows the member (the position really is cleared: the character goes to its seat).
 */
export type HoldState = {
  roomId: string | null;
  /** The last snapshot's positions as read (without held entries). */
  shown: readonly RoomPositionDto[];
  /** By member id: the kept entry and the presence request id (`until`) whose answer releases it. */
  held: ReadonlyMap<string, { entry: RoomPositionDto; until: number }>;
};

export const EMPTY_HOLD: HoldState = { roomId: null, shown: [], held: new Map() };

export type HoldInput = {
  roomId: string | null;
  /** The snapshot's positions; null: no snapshot for this room. */
  positions: readonly RoomPositionDto[] | null;
  /** Members in the room's presence; null: not loaded. */
  memberIds: ReadonlySet<string> | null;
  /** The id of the last completed presence request. */
  answered: number;
  /** The id the next presence request gets. */
  nextSeq: number;
};

export function holdCleared(
  prev: HoldState,
  input: HoldInput,
): { state: HoldState; positions: RoomPositionDto[]; requested: boolean } {
  const { roomId, positions, memberIds } = input;
  if (positions === null || memberIds === null || roomId !== prev.roomId) {
    const state =
      positions === null ? { ...EMPTY_HOLD, roomId } : { ...EMPTY_HOLD, roomId, shown: positions };
    return { state, positions: positions ? [...positions] : [], requested: false };
  }
  const now = new Set(positions.map((p) => p.memberId));
  const held = new Map<string, { entry: RoomPositionDto; until: number }>();
  for (const [id, h] of prev.held) {
    if (!now.has(id) && memberIds.has(id) && input.answered < h.until) held.set(id, h);
  }
  let requested = false;
  for (const p of prev.shown) {
    if (now.has(p.memberId) || held.has(p.memberId) || !memberIds.has(p.memberId)) continue;
    held.set(p.memberId, { entry: p, until: input.nextSeq });
    requested = true;
  }
  return {
    state: { roomId, shown: positions, held },
    positions: [...positions, ...[...held.values()].map((h) => h.entry)],
    requested,
  };
}

/** A key that changes when a hold starts: the page refreshes the presence on it. */
export const holdKey = (s: HoldState): string =>
  [...s.held]
    .map(([id, h]) => `${id}:${h.until}`)
    .sort()
    .join(",");
