import { describe, expect, it } from "vitest";
import type { RoomPresenceResponse } from "@/lib/presence/types";
import {
  applyRoomPresenceResult,
  INITIAL_ROOM_PRESENCE,
  type RoomPresenceState,
} from "./room-presence-state";

const data = { roomId: "r1", workDate: "2026-12-01", members: [] } as RoomPresenceResponse;
const ready: RoomPresenceState = { status: "ready", data, errorCode: null, gone: false };

describe("applyRoomPresenceResult", () => {
  it("a read that worked is ready and not gone", () => {
    expect(
      applyRoomPresenceResult(INITIAL_ROOM_PRESENCE, { ok: true, value: data }, false),
    ).toEqual(ready);
  });
  it("a quiet not_found clears the data and marks the room gone", () => {
    expect(applyRoomPresenceResult(ready, { ok: false, code: "not_found" }, true)).toEqual({
      status: "error",
      data: null,
      errorCode: "not_found",
      gone: true,
    });
  });
  it("a loud not_found marks the room gone too", () => {
    expect(
      applyRoomPresenceResult(INITIAL_ROOM_PRESENCE, { ok: false, code: "not_found" }, false).gone,
    ).toBe(true);
  });
  it("other quiet errors keep the data", () => {
    expect(applyRoomPresenceResult(ready, { ok: false, code: "unavailable" }, true)).toBe(ready);
  });
  it("other loud errors show the error and are not gone", () => {
    expect(applyRoomPresenceResult(ready, { ok: false, code: "unavailable" }, false)).toEqual({
      status: "error",
      data: null,
      errorCode: "unavailable",
      gone: false,
    });
  });
});
