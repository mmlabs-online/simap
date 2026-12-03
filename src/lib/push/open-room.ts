/** Opening a room from a push click (pure). The worker sends a room id; the page maps it to a room code. */
import type { RoomDto } from "@/lib/rooms/types";

export const PUSH_ROOM_PARAM = "roomId";
export const OPEN_ROOM_MESSAGE = "simap:open-room";

const ROOM_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Reads `searchParams.getAll("roomId")`; null unless exactly one lower-case uuid. */
export function roomIdFromQuery(values: string[]): string | null {
  return values.length === 1 && ROOM_ID_RE.test(values[0]) ? values[0] : null;
}

export type PushRoomTarget = { kind: "wait" } | { kind: "go"; code: string } | { kind: "drop" };

/** `rooms` is the offered rooms of the signed-in org, or null while loading. An id outside it is dropped. */
export function pushRoomTarget(
  roomId: string,
  rooms: Pick<RoomDto, "id" | "code">[] | null,
): PushRoomTarget {
  if (rooms === null) return { kind: "wait" };
  const room = rooms.find((r) => r.id === roomId);
  return room ? { kind: "go", code: room.code } : { kind: "drop" };
}

/** The room id of a worker message `{type: "simap:open-room", roomId}`; null for anything else. */
export function openRoomRequest(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null;
  const d = data as Record<string, unknown>;
  if (d.type !== OPEN_ROOM_MESSAGE || typeof d.roomId !== "string") return null;
  return ROOM_ID_RE.test(d.roomId) ? d.roomId : null;
}
