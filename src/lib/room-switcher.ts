import { foldText } from "./search/fold";
import type { RoomDto } from "./rooms/types";
import { ROOM_LIMITS } from "./validate/room";

/** Keeps the previous list unless the new load is ready. */
export function keepGoodRooms(
  prev: RoomDto[],
  status: "loading" | "error" | "ready",
  rooms: RoomDto[],
): RoomDto[] {
  return status === "ready" ? rooms : prev;
}

/** The selection the select can show: the code if listed, else empty. */
export function visibleSelection(rooms: RoomDto[], selected: string): string {
  return rooms.some((r) => r.code === selected) ? selected : "";
}

const QUERY_ROOM_RE = new RegExp(`^[A-Z0-9._-]{1,${ROOM_LIMITS.code}}$`);

/** Reads `searchParams.getAll("room")`; null unless exactly one valid code (an invalid value is never echoed). */
export function roomCodeFromQuery(values: string[]): string | null {
  return values.length === 1 && QUERY_ROOM_RE.test(values[0]) ? values[0] : null;
}

/** The check-in view URL with optional `?room=` and `?seat=`. */
export function checkinRoomHref(
  pathname: string,
  room: string | null,
  seat: string | null,
): string {
  const q = new URLSearchParams();
  if (room !== null) q.set("room", room);
  if (seat !== null) q.set("seat", seat);
  const s = q.toString();
  return s ? `${pathname}?${s}` : pathname;
}

/** Where Go navigates in the check-in view: null for an empty or current selection. */
export function checkinGoTarget(
  pathname: string,
  selected: string,
  current: string | null,
): string | null {
  if (!selected || selected === current) return null;
  return checkinRoomHref(pathname, selected, null);
}

/** The rooms whose code or name contains `query`, ignoring case and diacritics; an empty query keeps all. */
export function filterRooms(rooms: RoomDto[], query: string): RoomDto[] {
  const q = foldText(query.trim());
  if (q === "") return rooms;
  return rooms.filter((r) => foldText(r.code).includes(q) || foldText(r.name).includes(q));
}

export type PickerState = { open: boolean; active: number };
export type PickerStep = { open: boolean; active: number; pick?: number; reset?: true };

/** The keyboard reducer of the room picker: null when the key is not the picker's (the input handles it). */
export function pickerKey(key: string, state: PickerState, count: number): PickerStep | null {
  const { open, active } = state;
  switch (key) {
    case "ArrowDown":
      return {
        open: true,
        active: open ? Math.min(active + 1, count - 1) : count > 0 ? Math.max(active, 0) : -1,
      };
    case "ArrowUp":
      return { open: true, active: Math.max(active - 1, count > 0 ? 0 : -1) };
    case "Home":
      return open ? { open, active: count > 0 ? 0 : -1 } : null;
    case "End":
      return open ? { open, active: count - 1 } : null;
    case "Enter":
      return open && active >= 0 && active < count
        ? { open: false, active: -1, pick: active }
        : null;
    case "Escape":
      return open ? { open: false, active: -1, reset: true } : null;
    case "Tab":
      return { open: false, active: -1 };
    default:
      return null;
  }
}
