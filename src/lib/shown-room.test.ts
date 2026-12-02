import { describe, expect, it } from "vitest";
import { parseStoredRoom, pickShownRoomId } from "./shown-room";

describe("shown-room", () => {
  it("parseStoredRoom", () => {
    expect(parseStoredRoom(null)).toBeNull();
    expect(parseStoredRoom("")).toBeNull();
    expect(parseStoredRoom("   ")).toBeNull();
    expect(parseStoredRoom(5)).toBeNull();
    expect(parseStoredRoom("r1")).toBe("r1");
  });

  it("pickShownRoomId", () => {
    expect(pickShownRoomId({ stored: "a", firstRoomId: "b" })).toBe("a");
    expect(pickShownRoomId({ stored: null, firstRoomId: "b" })).toBe("b");
    expect(pickShownRoomId({ stored: null, firstRoomId: null })).toBeNull();
  });
});
