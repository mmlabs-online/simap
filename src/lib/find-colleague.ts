import type { SeatHit } from "@/lib/search/types";
import { foldText } from "@/lib/search/fold";

/** PRE-12: the pure logic of "Find a colleague" (matching, rows, room switch and focus). */

export type FoundMember<M> = M & { id: string; displayName: string };

export type FoundSeat = { id: string; code: string; roomId: string; roomCode: string };

/** An open lobby room (PRE-16): a member can be checked in to it without a seat. */
export type FoundLobby = { roomId: string; roomCode: string; name: string };

/** One result row: a member and one of their seats, the lobby they are checked in to, or neither ("No seat"). */
export type FindRow<M> = {
  key: string;
  member: FoundMember<M>;
  seat: FoundSeat | null;
  lobby: FoundLobby | null;
  /** `null`: not found, and a read that could have found the member failed. */
  checkedIn: boolean | null;
};

/** A refusal of the caller, not of one room: rows from the other reads are not shown. */
const REFUSALS: readonly string[] = [
  "unauthenticated",
  "org_required",
  "forbidden",
  "member_deactivated",
  "org_maintenance",
];

export function readsOutcome(
  reads: readonly ({ ok: true } | { ok: false; code: string })[],
): "complete" | "partial" | "error" {
  const codes = reads.flatMap((r) => (r.ok ? [] : [r.code]));
  if (codes.length === 0) return "complete";
  return codes.length === reads.length || codes.some((c) => REFUSALS.includes(c))
    ? "error"
    : "partial";
}

/** Case and diacritics are ignored (DSH-02). An empty query matches nothing. */
export function matchesName(query: string, displayName: string): boolean {
  const q = foldText(query).trim();
  return q !== "" && foldText(displayName).includes(q);
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Rows per member in the given order. The seats of a member are the hits whose occupant id is the member's
 * (never matched by name). A seat is "checked in" only when the room presence lists the member at that seat (PRE-06).
 * The checked-in seat comes first, then room code and seat code. A member checked in to a lobby (a presence row with
 * no seat in a lobby room) gets that lobby as the first row, checked in, and has no "No seat" row (PRE-16).
 * With `failed` reads, a member the presence does not list is unknown (`null`) if one of those reads could have
 * listed them, and a member with no row whose seat search failed is left out (never "No seat").
 */
export function seatRows<M>({
  members,
  seatHits,
  presence,
  lobbies = [],
  failed,
}: {
  members: readonly FoundMember<M>[];
  seatHits: readonly SeatHit[];
  presence: readonly { memberId: string; seatId: string | null; roomId: string }[];
  lobbies?: readonly FoundLobby[];
  /** Members whose seat search failed, and rooms (lobbies included) whose presence read failed. */
  failed?: { seatMemberIds: ReadonlySet<string>; roomIds: ReadonlySet<string> };
}): FindRow<M>[] {
  const here = new Set(presence.map((p) => `${p.memberId}:${p.seatId}`));
  return members.flatMap((member): FindRow<M>[] => {
    const lobby = lobbies.find((l) =>
      presence.some((p) => p.memberId === member.id && p.seatId === null && p.roomId === l.roomId),
    );
    const lobbyRows: FindRow<M>[] = lobby
      ? [{ key: `${member.id}:lobby:${lobby.roomId}`, member, seat: null, lobby, checkedIn: true }]
      : [];
    const hits = seatHits.filter((h) => h.occupant?.id === member.id);
    const searchFailed = failed?.seatMemberIds.has(member.id) ?? false;
    const unknown =
      !presence.some((p) => p.memberId === member.id) &&
      (searchFailed || [...lobbies, ...hits].some((r) => failed?.roomIds.has(r.roomId) ?? false));
    const seats = hits
      .map((h) => ({
        seat: { id: h.id, code: h.code, roomId: h.roomId, roomCode: h.roomCode },
        checkedIn: unknown ? null : here.has(`${member.id}:${h.id}`),
      }))
      .sort(
        (a, b) =>
          Number(b.checkedIn === true) - Number(a.checkedIn === true) ||
          byText(a.seat.roomCode, b.seat.roomCode) ||
          byText(a.seat.code, b.seat.code),
      );
    if (seats.length === 0 && lobbyRows.length === 0) {
      if (searchFailed) return [];
      const checkedIn = unknown ? null : false;
      return [{ key: member.id, member, seat: null, lobby: null, checkedIn }];
    }
    return [
      ...lobbyRows,
      ...seats.map((s) => ({ key: `${member.id}:${s.seat.id}`, member, lobby: null, ...s })),
    ];
  });
}

export type FindTarget =
  | { kind: "seat"; roomCode: string; seatCode: string }
  | { kind: "lobby"; roomCode: string; name: string; memberId: string };

/**
 * What choosing a result does: switch room (then focus once the map is there) or focus the seat now. A lobby target
 * has no seat to focus: it is "ready" once its room is shown.
 */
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
    return {
      navigateTo: null,
      focusNow: target.kind === "lobby" || placedCodes.has(target.seatCode),
    };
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
    pending !== null &&
    pending.roomCode === shownRoomCode &&
    (pending.kind === "lobby" || placedCodes.has(pending.seatCode))
  );
}
