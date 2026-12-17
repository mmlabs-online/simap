export type ActiveRef = { roomId: string; seatId: string | null };

export type CheckInDecision = "same" | "refuse_other_room" | "refuse_no_seat" | "reopen" | "insert";

/** PRE-03: the one active check-in is decided before any seat check. `todayRowExists` = a row for today's work date. */
export function decideCheckIn(i: {
  active: ActiveRef | null;
  roomId: string;
  todayRowExists: boolean;
  lowestSeatId: string | null;
}): CheckInDecision {
  if (i.active) return i.active.roomId === i.roomId ? "same" : "refuse_other_room";
  if (i.lowestSeatId === null) return "refuse_no_seat";
  return i.todayRowExists ? "reopen" : "insert";
}

export type LobbyCheckInDecision =
  | "same"
  | "refuse_other_room"
  | "refuse_no_space"
  | "reopen"
  | "insert";

/** PRE-16: a lobby check-in has no seat; `canStand` = the lobby has a spawn tile (OQ-289). */
export function decideLobbyCheckIn(i: {
  active: ActiveRef | null;
  roomId: string;
  todayRowExists: boolean;
  canStand: boolean;
}): LobbyCheckInDecision {
  if (i.active) return i.active.roomId === i.roomId ? "same" : "refuse_other_room";
  if (!i.canStand) return "refuse_no_space";
  return i.todayRowExists ? "reopen" : "insert";
}

export type ProviderCheckInDecision = "skip_active" | "skip_today_row" | "skip_no_seat" | "insert";

/**
 * PRE-04 / G1: a provider only inserts. An active check-in of any source wins (first source wins, never a refusal),
 * and a row already written today (checked out) is never reopened, or every pull would undo a check-out.
 */
export function decideProviderCheckIn(i: {
  active: ActiveRef | null;
  todayRowExists: boolean;
  hasTarget: boolean;
}): ProviderCheckInDecision {
  if (i.active) return "skip_active";
  if (i.todayRowExists) return "skip_today_row";
  return i.hasTarget ? "insert" : "skip_no_seat";
}

export type ProviderTarget = "named_lobby" | "named_seat" | "fallback_lobby" | "skip_no_seat";

/**
 * PRE-04 / OQ-281: where a provider check-in lands. A named lobby wins, then the member's seat in the named room; with
 * a seat only elsewhere it is skipped; a member with no seat anywhere goes to the default lobby.
 */
export function decideProviderTarget(i: {
  namedLobby: boolean;
  lowestSeatId: string | null;
  seatAnywhere: boolean;
}): ProviderTarget {
  if (i.namedLobby) return "named_lobby";
  if (i.lowestSeatId !== null) return "named_seat";
  return i.seatAnywhere ? "skip_no_seat" : "fallback_lobby";
}

export type MoveRoomDecision =
  | "refuse_not_checked_in"
  | "same"
  | "refuse_not_found"
  | "refuse_disabled"
  | "refuse_seat_to_seat"
  | "to_seat_room"
  | "to_lobby";

/** PRE-16 *Move room*: no check-in, then the current room (idempotent), then the target, then the room types. */
export function decideMoveRoom(i: {
  active: ActiveRef | null;
  activeLobby: boolean;
  roomId: string;
  target: { lobby: boolean; disabled: boolean } | null;
}): MoveRoomDecision {
  if (!i.active) return "refuse_not_checked_in";
  if (i.active.roomId === i.roomId) return "same";
  if (!i.target) return "refuse_not_found";
  if (i.target.disabled) return "refuse_disabled";
  if (!i.activeLobby && !i.target.lobby) return "refuse_seat_to_seat";
  return i.target.lobby ? "to_lobby" : "to_seat_room";
}

export type MoveDecision = "refuse_not_checked_in" | "refuse_not_yours" | "noop" | "move";

/** D77: no active check-in comes first (409), then the target must be the member's own seat in the active room. */
export function decideMove(i: {
  active: ActiveRef | null;
  memberId: string;
  target: { id: string; roomId: string; occupantId: string | null } | null;
}): MoveDecision {
  if (!i.active) return "refuse_not_checked_in";
  const t = i.target;
  if (!t || t.occupantId !== i.memberId || t.roomId !== i.active.roomId) return "refuse_not_yours";
  return t.id === i.active.seatId ? "noop" : "move";
}

export function decideCheckOut(i: { active: ActiveRef | null }): "noop" | "check_out" {
  return i.active ? "check_out" : "noop";
}

/** PRE-05 / PRE-16 / D82: mirrors the SQL active rule (`activeWhere`) in `src/server/presence/sql.ts`. */
export function isActive(i: {
  workDate: string;
  today: string;
  checkedOut: boolean;
  seatId: string | null;
  roomLobby: boolean;
  seatOccupantId: string | null;
  memberId: string;
}): boolean {
  return (
    i.workDate === i.today &&
    !i.checkedOut &&
    (i.seatId === null ? i.roomLobby : i.seatOccupantId === i.memberId)
  );
}
