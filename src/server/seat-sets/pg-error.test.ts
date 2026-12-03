import { describe, expect, it } from "vitest";
import { seatSetConflict } from "./pg-error";

describe("seatSetConflict", () => {
  it("maps the seat_sets constraints to domain refusals", () => {
    expect(seatSetConflict({ code: "23505", constraint: "seat_sets_org_name_key" })).toEqual({
      status: 409,
      code: "seat_set_name_taken",
    });
    for (const c of ["seat_sets_desk_fkey", "seat_sets_chair_fkey"]) {
      expect(seatSetConflict({ code: "23503", constraint: c })).toEqual({
        status: 422,
        code: "seat_set_item_invalid",
      });
    }
    expect(
      seatSetConflict({ code: "23514", constraint: "seat_sets_default_not_hidden_check" }),
    ).toEqual({ status: 422, code: "not_allowed" });
    expect(seatSetConflict({ code: "23514", constraint: "seat_sets_keys_check" })).toEqual({
      status: 422,
      code: "seat_set_item_required",
    });
  });

  it("anything else is null", () => {
    expect(seatSetConflict({ code: "23505", constraint: "other" })).toBeNull();
    expect(seatSetConflict({ code: "23503", constraint: "seats_seat_set_fkey" })).toBeNull();
    expect(seatSetConflict({ code: "40001" })).toBeNull();
    expect(seatSetConflict(null)).toBeNull();
    expect(seatSetConflict("23505")).toBeNull();
  });
});
