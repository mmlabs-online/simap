/** The room whose unread count the tab title shows (PRE-08, D104). */

export const SHOWN_ROOM_KEY = "simap.shownRoom";

export function parseStoredRoom(raw: unknown): string | null {
  return typeof raw === "string" && raw.trim() !== "" ? raw : null;
}

/** The room last shown on the check-in view wins; before that, the PRE-01 first room. */
export function pickShownRoomId(input: {
  stored: string | null;
  firstRoomId: string | null;
}): string | null {
  return input.stored ?? input.firstRoomId;
}
