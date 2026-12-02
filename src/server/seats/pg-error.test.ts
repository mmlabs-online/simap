import { describe, expect, it } from "vitest";
import { roomDisabled, seatConflict } from "./pg-error";

const e = (code: string, constraint?: string) =>
  Object.assign(new Error("x"), { code, constraint });

describe("seatConflict", () => {
  it("23503 on devices_seat_fkey maps to seat_not_empty", () => {
    expect(seatConflict(e("23503", "devices_seat_fkey"))).toBe("seat_not_empty");
  });
  it("other constraints or codes map to null", () => {
    expect(seatConflict(e("23503", "seats_room_fkey"))).toBeNull();
    expect(seatConflict(e("23505", "devices_seat_fkey"))).toBeNull();
    expect(seatConflict(new Error("x"))).toBeNull();
    expect(seatConflict(null)).toBeNull();
  });
});

describe("roomDisabled", () => {
  it("maps both backstop constraints on 23514", () => {
    expect(roomDisabled(e("23514", "seats_occupant_room_enabled"))).toBe(true);
    expect(roomDisabled(e("23514", "devices_seat_room_enabled"))).toBe(true);
  });
  it("does not map other 23514 constraints, other codes or non-errors", () => {
    expect(roomDisabled(e("23514", "devices_primary_owner_is_occupant"))).toBe(false);
    expect(roomDisabled(e("23514", "rooms_disabled_empty"))).toBe(false);
    expect(roomDisabled(e("23505", "seats_occupant_room_enabled"))).toBe(false);
    expect(roomDisabled(null)).toBe(false);
  });
});
