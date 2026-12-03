import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STANDARD_SEAT_SHAPE, anchorKey, toSeatShape } from "./shape";

describe("toSeatShape", () => {
  it("accepts the three modes with consistent keys", () => {
    expect(toSeatShape("desk_chair", "desk.single", "chair.office")).toEqual({
      mode: "desk_chair",
      deskKey: "desk.single",
      chairKey: "chair.office",
    });
    expect(toSeatShape("desk", "desk.single", null)).toEqual({
      mode: "desk",
      deskKey: "desk.single",
      chairKey: null,
    });
    expect(toSeatShape("chair", null, "chair.office")).toEqual({
      mode: "chair",
      deskKey: null,
      chairKey: "chair.office",
    });
  });

  it("refuses an unknown mode, a missing required key, an extra key and a non-string key", () => {
    expect(toSeatShape("sofa", "a", "b")).toBeNull();
    expect(toSeatShape("desk_chair", "desk.single", null)).toBeNull();
    expect(toSeatShape("desk", null, null)).toBeNull();
    expect(toSeatShape("chair", null, null)).toBeNull();
    expect(toSeatShape("desk", "desk.single", "chair.office")).toBeNull();
    expect(toSeatShape("chair", "desk.single", "chair.office")).toBeNull();
    expect(toSeatShape("desk", 1, null)).toBeNull();
    expect(toSeatShape("desk_chair", "", "chair.office")).toBeNull();
  });
});

describe("anchorKey", () => {
  it("is the desk key for desk_chair and desk, the chair key for chair", () => {
    expect(anchorKey({ mode: "desk_chair", deskKey: "d", chairKey: "c" })).toBe("d");
    expect(anchorKey({ mode: "desk", deskKey: "d", chairKey: null })).toBe("d");
    expect(anchorKey({ mode: "chair", deskKey: null, chairKey: "c" })).toBe("c");
  });

  it("STANDARD_SEAT_SHAPE matches the migration seed", () => {
    const sql = readFileSync(
      new URL("../../../db/migrations/20261203120000_seat_sets.sql", import.meta.url),
      "utf8",
    );
    expect(sql).toContain(
      `'${STANDARD_SEAT_SHAPE.mode}', '${STANDARD_SEAT_SHAPE.deskKey}', '${STANDARD_SEAT_SHAPE.chairKey}'`,
    );
  });
});
