/** Postgres NOTIFY channel for room signals (D93). One per database. */
export const ROOM_EVENTS_CHANNEL = "simap_room_events";

export const ROOM_SIGNAL_KINDS = [
  "presence",
  "chat",
  "positions",
  "emotes",
  "music",
  "lottery",
  "battle",
  "xidach",
  "tug",
] as const;
export type RoomSignalKind = (typeof ROOM_SIGNAL_KINDS)[number];

/** The NOTIFY payload: only ids and the kind, never member or message data. */
export function buildRoomSignal(org: string, room: string, kind: RoomSignalKind): string {
  if (!(ROOM_SIGNAL_KINDS as readonly string[]).includes(kind)) {
    throw new RangeError("buildRoomSignal: unknown kind");
  }
  return JSON.stringify({ org, room, kind });
}

/** Postgres NOTIFY channel for member signals (NTF-01). Own channel so `parseRoomSignal` stays as is. */
export const MEMBER_EVENTS_CHANNEL = "simap_member_events";

export const MEMBER_SIGNAL_KINDS = ["notification"] as const;
export type MemberSignalKind = (typeof MEMBER_SIGNAL_KINDS)[number];

/** The NOTIFY payload: only ids and the kind, never notification content. */
export function buildMemberSignal(org: string, member: string, kind: MemberSignalKind): string {
  if (!(MEMBER_SIGNAL_KINDS as readonly string[]).includes(kind)) {
    throw new RangeError("buildMemberSignal: unknown kind");
  }
  return JSON.stringify({ org, member, kind });
}

/** The kind of a member `signal` event's data, or null when it is malformed or unknown. */
export function memberKindOf(data: string): MemberSignalKind | null {
  try {
    const k = (JSON.parse(data) as { kind?: unknown } | null)?.kind;
    return (MEMBER_SIGNAL_KINDS as readonly unknown[]).includes(k) ? (k as MemberSignalKind) : null;
  } catch {
    return null;
  }
}
