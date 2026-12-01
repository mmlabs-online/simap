import { describe, expect, it } from "vitest";
import { canSeeRoom, offeredRooms } from "./visibility";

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
