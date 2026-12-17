import type { Load } from "./checkin-popup";
import { checkinRoomHref } from "./room-switcher";
import { defaultLobby } from "./rooms/visibility";
import type { RoomDto } from "./rooms/types";

/** PRE-02 (D109): the rooms the Request-a-seat dropdown offers: every open room, by room code. */
export function requestCardRooms<T extends Pick<RoomDto, "code" | "disabled">>(
  rooms: readonly T[],
): T[] {
  return rooms.filter((r) => !r.disabled).sort((a, b) => a.code.localeCompare(b.code));
}

/** The room selected first: the `?room=` room when it is offered, else the default lobby, else the first by code, else null (PRE-02). */
export function requestCardDefault(
  rooms: readonly { code: string; lobby?: boolean }[],
  requested: string | null,
): string | null {
  if (requested !== null && rooms.some((r) => r.code === requested)) return requested;
  return defaultLobby(rooms)?.code ?? rooms[0]?.code ?? null;
}

export type PendingRequestLine = { id: string; seatCode: string; roomName: string };

/** The member's pending requests for the card; a room missing from the list shows its code. */
export function pendingRequestLines(
  items: readonly {
    id: string;
    status: string;
    seat: { code: string; roomCode: string };
  }[],
  rooms: readonly Pick<RoomDto, "code" | "name">[],
): PendingRequestLine[] {
  const nameOf = new Map(rooms.map((r) => [r.code, r.name]));
  return items
    .filter((i) => i.status === "pending")
    .map((i) => ({
      id: i.id,
      seatCode: i.seat.code,
      roomName: nameOf.get(i.seat.roomCode) ?? i.seat.roomCode,
    }));
}

/**
 * Whether the Request-a-seat card shows (PRE-02, D109): a member with no seat at all, once the seats and rooms are
 * known, until "Choose a seat" opened a room that is still shown, and not once the member checked in today (a lobby
 * check-in, PRE-02). A presence error leaves the card as before.
 */
export function requestCardOpen(input: {
  seats: Load;
  seatCount: number;
  rooms: Load;
  presence: Load;
  /** `checkedInToday`. */
  today: boolean;
  browsing: boolean;
  shownIsRoom: boolean;
}): boolean {
  if (input.seats !== "ready" || input.seatCount > 0 || input.rooms !== "ready") return false;
  if (input.presence === "loading" || input.today) return false;
  return !input.browsing || !input.shownIsRoom;
}

/** Where "Choose a seat" goes: the chosen room; the `?seat=` seat stays only when the chosen room is the linked one. */
export function chooseHref(
  pathname: string,
  code: string,
  requested: string | null,
  seatCode: string | null,
): string {
  return checkinRoomHref(pathname, code, code === requested ? seatCode : null);
}

/**
 * Which check-in view shows once the welcome and request cards are out of the way. A failed rooms list only blocks a
 * member who has no room to show; one with a seat keeps the map.
 */
export function checkinViewChoice(input: {
  seats: Load;
  rooms: Load;
  shownKind: "room" | "loading" | "noSeat";
}): "seatsError" | "roomsError" | "loading" | "room" {
  if (input.seats === "error") return "seatsError";
  if (input.rooms === "error" && input.shownKind !== "room") return "roomsError";
  return input.shownKind === "room" ? "room" : "loading";
}
