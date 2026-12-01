/** Postgres NOTIFY channel for room signals (D93). One per database. */
export const ROOM_EVENTS_CHANNEL = "simap_room_events";

export const ROOM_SIGNAL_KINDS = ["presence", "chat"] as const;
export type RoomSignalKind = (typeof ROOM_SIGNAL_KINDS)[number];

/** The NOTIFY payload: only ids and the kind, never member or message data. */
export function buildRoomSignal(org: string, room: string, kind: RoomSignalKind): string {
  if (!(ROOM_SIGNAL_KINDS as readonly string[]).includes(kind)) {
    throw new RangeError("buildRoomSignal: unknown kind");
  }
  return JSON.stringify({ org, room, kind });
}
