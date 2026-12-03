import { describe, expect, it } from "vitest";
import { openRoomRequest, pushRoomTarget, roomIdFromQuery } from "./open-room";

const ID = "0b9f2b7e-3c1a-4d55-9a0e-1f2e3d4c5b6a";

describe("roomIdFromQuery", () => {
  it("accepts exactly one lower-case uuid", () => {
    expect(roomIdFromQuery([ID])).toBe(ID);
    expect(roomIdFromQuery([])).toBeNull();
    expect(roomIdFromQuery([ID, ID])).toBeNull();
    expect(roomIdFromQuery(["../x"])).toBeNull();
    expect(roomIdFromQuery([ID.toUpperCase()])).toBeNull();
  });
});

describe("pushRoomTarget", () => {
  it("waits, goes to the code, or drops an unknown id", () => {
    expect(pushRoomTarget(ID, null)).toEqual({ kind: "wait" });
    expect(pushRoomTarget(ID, [{ id: ID, code: "A-1" }])).toEqual({ kind: "go", code: "A-1" });
    expect(pushRoomTarget(ID, [{ id: "other", code: "B" }])).toEqual({ kind: "drop" });
  });
});

describe("openRoomRequest", () => {
  it("accepts only the worker message with a uuid", () => {
    expect(openRoomRequest({ type: "simap:open-room", roomId: ID })).toBe(ID);
    for (const bad of [
      null,
      "x",
      {},
      { type: "other", roomId: ID },
      { type: "simap:open-room", roomId: "x" },
      { type: "simap:open-room" },
    ]) {
      expect(openRoomRequest(bad)).toBeNull();
    }
  });
});
