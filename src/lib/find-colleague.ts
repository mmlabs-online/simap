import type { SeatHit } from "@/lib/search/types";
import { foldText } from "@/lib/search/fold";

/** PRE-12: the pure logic of "Find a colleague" (matching, rows, room switch and focus). */

export type FoundMember<M> = M & { id: string; displayName: string };

export type FoundSeat = { id: string; code: string; roomId: string; roomCode: string };

/** One result row: a member and one of their seats, or `seat: null` ("No seat"). */
export type FindRow<M> = {
  key: string;
  member: FoundMember<M>;
  seat: FoundSeat | null;
  checkedIn: boolean;
};

/** Case and diacritics are ignored (DSH-02). An empty query matches nothing. */
export function matchesName(query: string, displayName: string): boolean {
  const q = foldText(query).trim();
  return q !== "" && foldText(displayName).includes(q);
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Rows per member in the given order. The seats of a member are the hits whose occupant id is the member's
 * (never matched by name). A seat is "checked in" only when the room presence lists the member at that seat (PRE-06).
 * The checked-in seat comes first, then room code and seat code.
 */
export function seatRows<M>({
  members,
  seatHits,
  presence,
}: {
  members: readonly FoundMember<M>[];
  seatHits: readonly SeatHit[];
  presence: readonly { memberId: string; seatId: string }[];
}): FindRow<M>[] {
  const here = new Set(presence.map((p) => `${p.memberId}:${p.seatId}`));
  return members.flatMap((member): FindRow<M>[] => {
    const seats = seatHits
      .filter((h) => h.occupant?.id === member.id)
      .map((h) => ({
        seat: { id: h.id, code: h.code, roomId: h.roomId, roomCode: h.roomCode },
        checkedIn: here.has(`${member.id}:${h.id}`),
      }))
      .sort(
        (a, b) =>
          Number(b.checkedIn) - Number(a.checkedIn) ||
          byText(a.seat.roomCode, b.seat.roomCode) ||
          byText(a.seat.code, b.seat.code),
      );
    if (seats.length === 0) return [{ key: member.id, member, seat: null, checkedIn: false }];
    return seats.map((s) => ({ key: `${member.id}:${s.seat.id}`, member, ...s }));
  });
}

export type FindTarget = { roomCode: string; seatCode: string };

/** What choosing a result does: switch room (then focus once the map is there) or focus the seat now. */
export function focusPlan({
  shownRoomCode,
  placedCodes,
  target,
}: {
  shownRoomCode: string | null;
  placedCodes: ReadonlySet<string>;
  target: FindTarget;
}): { navigateTo: string | null; focusNow: boolean } {
  if (shownRoomCode === target.roomCode) {
    return { navigateTo: null, focusNow: placedCodes.has(target.seatCode) };
  }
  return { navigateTo: target.roomCode, focusNow: false };
}

/** A pending focus is applied only when the target room's map is shown and has the seat. */
export function readyToFocus({
  pending,
  shownRoomCode,
  placedCodes,
}: {
  pending: FindTarget | null;
  shownRoomCode: string | null;
  placedCodes: ReadonlySet<string>;
}): boolean {
  return (
    pending !== null && pending.roomCode === shownRoomCode && placedCodes.has(pending.seatCode)
  );
}
