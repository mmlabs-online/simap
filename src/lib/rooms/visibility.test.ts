import { describe, expect, it } from "vitest";
import { canSeeRoom, defaultLobby, hasSeatInRoom, offeredRooms } from "./visibility";

describe("canSeeRoom", () => {
  it("shows an enabled room to every tier", () => {
    for (const t of ["user", "manager", "admin"] as const) expect(canSeeRoom(t, false)).toBe(true);
  });
  it("hides a disabled room from a User only", () => {
    expect(canSeeRoom("user", true)).toBe(false);
    expect(canSeeRoom("manager", true)).toBe(true);
    expect(canSeeRoom("admin", true)).toBe(true);
  });
});

describe("offeredRooms", () => {
  it("drops disabled rooms and keeps the order", () => {
    const rooms = [
      { id: "a", disabled: false },
      { id: "b", disabled: true },
      { id: "c", disabled: false },
    ];
    expect(offeredRooms(rooms).map((r) => r.id)).toEqual(["a", "c"]);
  });
});

describe("hasSeatInRoom", () => {
  const seats = [{ roomCode: "A1" }, { roomCode: "B2" }];
  it("is false for a null code and for no seats", () => {
    expect(hasSeatInRoom(seats, null)).toBe(false);
    expect(hasSeatInRoom([], "A1")).toBe(false);
  });
  it("matches a room code exactly (case-sensitive)", () => {
    expect(hasSeatInRoom(seats, "B2")).toBe(true);
    expect(hasSeatInRoom(seats, "C3")).toBe(false);
    expect(hasSeatInRoom(seats, "b2")).toBe(false);
  });
});

describe("defaultLobby", () => {
  it("DL1: the first open lobby by code; a disabled lobby is skipped", () => {
    const rooms = [
      { code: "A1", lobby: false },
      { code: "L2", lobby: true },
      { code: "L0", lobby: true, disabled: true },
      { code: "L1", lobby: true, disabled: false },
    ];
    expect(defaultLobby(rooms)?.code).toBe("L1");
  });
  it("DL2: no open lobby gives null", () => {
    expect(defaultLobby([])).toBeNull();
    expect(defaultLobby([{ code: "A1" }, { code: "L1", lobby: true, disabled: true }])).toBeNull();
  });
});
