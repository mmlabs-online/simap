import { describe, expect, it } from "vitest";
import { parseStoredRoom, pickShownRoomId, resolveFirstRoomId } from "./shown-room";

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

describe("resolveFirstRoomId", () => {
  const offered = [
    { id: "id-a", code: "A" },
    { id: "id-b", code: "B" },
  ];
  const base = { ready: true, presence: null, seatRoomCodes: ["B"], offered };

  it("resolves the seat room to its id", () => {
    expect(resolveFirstRoomId(base)).toBe("id-b");
  });
  it("noSeat gives null", () => {
    expect(resolveFirstRoomId({ ...base, seatRoomCodes: [] })).toBeNull();
  });
  it("a first room that is not offered gives null", () => {
    expect(resolveFirstRoomId({ ...base, seatRoomCodes: ["Z"] })).toBeNull();
  });
  it("SR1: a seatless member resolves the default lobby's id", () => {
    const withLobby = [...offered, { id: "id-l", code: "L1", lobby: true }];
    expect(resolveFirstRoomId({ ...base, seatRoomCodes: [], offered: withLobby })).toBe("id-l");
    expect(resolveFirstRoomId({ ...base, offered: withLobby })).toBe("id-b");
  });
  it("not ready gives null", () => {
    expect(resolveFirstRoomId({ ...base, ready: false })).toBeNull();
  });
});
