import type { RoomPresenceResponse } from "@/lib/presence/types";

export type RoomPresenceState = {
  status: "loading" | "ready" | "error";
  data: RoomPresenceResponse | null;
  errorCode: string | null;
  /** The room answered 404: it was disabled or deleted, so the view must leave it (ROO-03). */
  gone: boolean;
};

export const INITIAL_ROOM_PRESENCE: RoomPresenceState = {
  status: "loading",
  data: null,
  errorCode: null,
  gone: false,
};

/** The next state after a room presence read. A `not_found` always clears the data and marks the room gone, quiet or not. */
export function applyRoomPresenceResult(
  prev: RoomPresenceState,
  result: { ok: true; value: RoomPresenceResponse } | { ok: false; code: string },
  quiet: boolean,
): RoomPresenceState {
  if (result.ok) return { status: "ready", data: result.value, errorCode: null, gone: false };
  if (result.code === "not_found") {
    return { status: "error", data: null, errorCode: "not_found", gone: true };
  }
  return quiet ? prev : { status: "error", data: null, errorCode: result.code, gone: false };
}
