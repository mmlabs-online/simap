import { firstRoomInputs } from "@/lib/checkin-popup";
import { firstRoom } from "@/lib/checkin-room";
import type { MyPresenceResponse } from "@/lib/presence/types";
import { defaultLobby } from "@/lib/rooms/visibility";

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

/** The PRE-01 first room as a room id: not ready or no seat and no open lobby gives null; a room not offered (disabled or hidden) gives null. */
export function resolveFirstRoomId(input: {
  ready: boolean;
  presence: MyPresenceResponse | null;
  seatRoomCodes: readonly string[];
  offered: readonly { id: string; code: string; lobby?: boolean }[];
}): string | null {
  if (!input.ready) return null;
  const first = firstRoom({
    ...firstRoomInputs(input.presence),
    seatRoomCodes: input.seatRoomCodes,
    defaultLobbyCode: defaultLobby(input.offered)?.code ?? null,
  });
  if (first.kind !== "room") return null;
  return input.offered.find((r) => r.code === first.code)?.id ?? null;
}
