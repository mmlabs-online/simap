import { describe, expect, it } from "vitest";
import { characterOptionConflict } from "./pg-error";

describe("characterOptionConflict", () => {
  it("maps the name key to 409 and the checks to 422; anything else is null", () => {
    expect(
      characterOptionConflict({ code: "23505", constraint: "character_colours_org_kind_name_key" }),
    ).toEqual({ status: 409, code: "option_name_taken" });
    for (const c of [
      "character_colours_name_check",
      "character_colours_hex_check",
      "character_colours_kind_check",
      "character_hair_styles_name_check",
      "wardrobe_items_name_check",
    ]) {
      expect(characterOptionConflict({ code: "23514", constraint: c })).toEqual({
        status: 422,
        code: "invalid_option",
      });
    }
    expect(
      characterOptionConflict({ code: "23514", constraint: "wardrobe_items_slot_check" }),
    ).toBeNull();
    expect(characterOptionConflict({ code: "23505", constraint: "other" })).toBeNull();
    expect(characterOptionConflict(new Error("x"))).toBeNull();
    expect(characterOptionConflict(null)).toBeNull();
  });
});
