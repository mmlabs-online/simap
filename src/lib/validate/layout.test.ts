import { describe, expect, it } from "vitest";
import type { Rotation } from "@/lib/sprites/layout";
import {
  LAYOUT_LIMITS,
  checkLayoutRules,
  floorCellsWithinCap,
  fixturesOnDesks,
  footprintAt,
  footprintOf,
  parseLayoutSave,
  registryFootprints,
  seatPartsOf,
  validateLayoutSave,
  type FootprintLookup,
  type LayoutRulesInput,
} from "./layout";
import type { SeatShape } from "@/lib/seat-sets/shape";
import { isCustomKey, registrySpecs } from "@/lib/sprites/item-spec";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const seat = (n: number, x: number, y: number, rotation = 0, sprite = "desk.single") => ({
  id: id(n),
  sprite,
  x,
  y,
  rotation,
});
const fx = (sprite: string, x: number, y: number, rotation = 0) => ({ sprite, x, y, rotation });

const save = (over: Record<string, unknown> = {}) => ({
  baseVersion: 0,
  w: 12,
  h: 8,
  floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 12, h: 8 }],
  seats: [seat(1, 2, 2)],
  fixtures: [fx("plant.large", 0, 0)],
  ...over,
});

const code = (body: unknown) => {
  const r = validateLayoutSave(body);
  return r.ok ? "ok" : r.code;
};

const rules = (over: Partial<LayoutRulesInput>) =>
  checkLayoutRules({ w: 12, h: 8, floors: [], seats: [], fixtures: [], ...over });

describe("validateLayoutSave", () => {
  describe("shape", () => {
    it("accepts a minimal valid save", () => {
      const r = validateLayoutSave(save());
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value.seats[0]).toEqual(seat(1, 2, 2));
    });

    it("refuses non-object, missing field, unknown key at each level", () => {
      for (const body of [null, [], "x", 1]) expect(code(body)).toBe("invalid_request");
      const { floors: _f, ...missing } = save();
      expect(code(missing)).toBe("invalid_request");
      expect(code({ ...save(), extra: 1 })).toBe("invalid_request");
      expect(code(save({ floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 1, h: 1, z: 1 }] }))).toBe(
        "invalid_request",
      );
      expect(code(save({ seats: [{ ...seat(1, 2, 2), extra: 1 }] }))).toBe("invalid_request");
      expect(code(save({ fixtures: [{ ...fx("plant.large", 0, 0), id: id(9) }] }))).toBe(
        "invalid_request",
      );
    });

    it("refuses floats, strings and NaN-like values for x, y, w, h, rotation, baseVersion", () => {
      for (const bad of [1.5, "1", Number.NaN, Infinity, null, -1 / 0]) {
        expect(code(save({ w: bad })), `w ${String(bad)}`).toBe("invalid_request");
        expect(code(save({ h: bad }))).toBe("invalid_request");
        expect(code(save({ baseVersion: bad }))).toBe("invalid_request");
        expect(code(save({ seats: [seat(1, bad as number, 2)] }))).toBe("invalid_request");
        expect(code(save({ seats: [seat(1, 2, bad as number)] }))).toBe("invalid_request");
        expect(code(save({ seats: [seat(1, 2, 2, bad as number)] }))).toBe("invalid_request");
        expect(code(save({ fixtures: [fx("plant.large", bad as number, 0)] }))).toBe(
          "invalid_request",
        );
        expect(code(save({ floors: [{ sprite: "floor.wood", x: 0, y: 0, w: bad, h: 1 }] }))).toBe(
          "invalid_request",
        );
      }
      expect(code(save({ baseVersion: -1 }))).toBe("invalid_request");
    });

    it("refuses non-canonical seat id and duplicate seat id", () => {
      expect(code(save({ seats: [{ ...seat(1, 2, 2), id: "seat-1" }] }))).toBe("invalid_request");
      expect(
        code(save({ seats: [{ ...seat(1, 2, 2), id: "0000000A-0000-4000-8000-000000000001" }] })),
      ).toBe("invalid_request");
      expect(code(save({ seats: [seat(1, 2, 2), seat(1, 6, 2)] }))).toBe("invalid_request");
    });

    it("refuses more than the seat, fixture and floor caps", () => {
      const seats = Array.from({ length: LAYOUT_LIMITS.seats + 1 }, (_, i) => seat(i + 1, 0, 0));
      expect(code(save({ seats }))).toBe("invalid_request");
      const fixtures = Array.from({ length: LAYOUT_LIMITS.fixtures + 1 }, () =>
        fx("prop.mug", 0, 0),
      );
      expect(code(save({ fixtures }))).toBe("invalid_request");
      const floors = Array.from({ length: LAYOUT_LIMITS.floors + 1 }, () => ({
        sprite: "floor.wood",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      }));
      expect(code(save({ floors }))).toBe("invalid_request");
    });
  });

  describe("chair.public (GAME-026)", () => {
    it("validates as a fixture at every rotation and blocks overlap with a blocking fixture", () => {
      for (const r of [0, 90, 180, 270])
        expect(code(save({ fixtures: [fx("chair.public", 5, 5, r)] })), `r${r}`).toBe("ok");
      expect(code(save({ fixtures: [fx("chair.public", 5, 5), fx("cabinet.filing", 5, 5)] }))).toBe(
        "layout_overlap",
      );
    });

    it("is refused as a seat", () => {
      expect(code(save({ seats: [seat(1, 2, 2, 0, "chair.public")] }))).toBe(
        "layout_unknown_sprite",
      );
    });
  });

  describe("sprites", () => {
    it("refuses unknown key and prototype names (constructor, __proto__)", () => {
      for (const sprite of ["nope", "constructor", "__proto__", "toString", ""]) {
        expect(code(save({ fixtures: [fx(sprite, 0, 0)] })), sprite).toBe("layout_unknown_sprite");
      }
    });

    it("refuses a full directional key (desk.single.e, door.e)", () => {
      expect(code(save({ seats: [seat(1, 2, 2, 0, "desk.single.e")] }))).toBe(
        "layout_unknown_sprite",
      );
      expect(code(save({ fixtures: [fx("door.e", 0, 0)] }))).toBe("layout_unknown_sprite");
    });

    it("seats accept only desk.single; desk.pair is refused", () => {
      expect(code(save({ seats: [seat(1, 2, 2, 0, "desk.pair")] }))).toBe("layout_unknown_sprite");
      expect(code(save({ seats: [seat(1, 2, 2, 0, "sofa")] }))).toBe("layout_unknown_sprite");
    });

    it("fixtures refuse desk, chair, floor, device, avatar and state keys", () => {
      for (const sprite of [
        "desk.single",
        "chair.office",
        "floor.wood",
        "device.pc",
        "device.laptop",
        "avatar.body.front",
        "state.cannot",
      ]) {
        expect(code(save({ fixtures: [fx(sprite, 0, 0)] })), sprite).toBe("layout_unknown_sprite");
      }
      expect(code(save({ floors: [{ sprite: "sofa", x: 0, y: 0, w: 1, h: 1 }] }))).toBe(
        "layout_unknown_sprite",
      );
    });

    it("accepts wall.side.e at rotation 0 and refuses the non-key wall.side", () => {
      expect(code(save({ fixtures: [fx("wall.side.e", 5, 5)] }))).toBe("ok");
      expect(code(save({ fixtures: [fx("wall.side", 5, 5)] }))).toBe("layout_unknown_sprite");
    });
  });

  describe("rotation", () => {
    it("refuses 45 and 360", () => {
      expect(code(save({ seats: [seat(1, 2, 2, 45)] }))).toBe("layout_bad_rotation");
      expect(code(save({ fixtures: [fx("door", 5, 5, 360)] }))).toBe("layout_bad_rotation");
      expect(code(save({ fixtures: [fx("door", 5, 5, -90)] }))).toBe("layout_bad_rotation");
    });

    it("accepts all four on directional sprites", () => {
      for (const r of [0, 90, 180, 270]) {
        expect(code(save({ fixtures: [fx("door", 6, 4, r)] })), String(r)).toBe("ok");
        expect(code(save({ seats: [seat(1, 5, 3, r)] })), String(r)).toBe("ok");
      }
    });

    it("refuses 90 on plant.large, accepts 0", () => {
      expect(code(save({ fixtures: [fx("plant.large", 6, 4, 90)] }))).toBe("layout_bad_rotation");
      expect(code(save({ fixtures: [fx("plant.large", 6, 4, 0)] }))).toBe("ok");
    });

    it("SIM-252 vertical sofa: 90 and 270 save; 180 gives layout_bad_rotation; bounds and overlap use the 1x2 footprint; 0 is unchanged", () => {
      for (const r of [0, 90, 270]) {
        expect(code(save({ fixtures: [fx("sofa", 6, 4, r)] })), String(r)).toBe("ok");
      }
      expect(code(save({ fixtures: [fx("sofa", 6, 4, 180)] }))).toBe("layout_bad_rotation");
      // h = 8: a sofa at 90 at y = 7 would need rows 7 and 8.
      expect(code(save({ fixtures: [fx("sofa", 6, 7, 90)] }))).toBe("layout_out_of_bounds");
      expect(code(save({ fixtures: [fx("sofa", 6, 6, 90)] }))).toBe("ok");
      for (const y of [4, 5]) {
        expect(
          code(save({ fixtures: [fx("sofa", 6, 4, 90), fx("plant.large", 6, y)] })),
          String(y),
        ).toBe("layout_overlap");
      }
      expect(code(save({ fixtures: [fx("sofa", 6, 4, 90), fx("plant.large", 6, 6)] }))).toBe("ok");
    });
  });

  describe("footprint", () => {
    it("desk.single 0→[2,1], 90→[1,2]; door 0→[1,2], 90→[2,1]; table.meeting 0→[3,2], 90→[2,3]; prop.mug→[1,1]", () => {
      expect(footprintOf("desk.single", 0)).toEqual([2, 1]);
      expect(footprintOf("desk.single", 90)).toEqual([1, 2]);
      expect(footprintOf("door", 0)).toEqual([1, 2]);
      expect(footprintOf("door", 90)).toEqual([2, 1]);
      expect(footprintOf("table.meeting", 0)).toEqual([3, 2]);
      expect(footprintOf("table.meeting", 90)).toEqual([2, 3]);
      expect(footprintOf("prop.mug", 0)).toEqual([1, 1]);
      expect(footprintOf("nope", 0)).toBeNull();
    });
  });

  describe("bounds", () => {
    it("refuses negative, right-edge and bottom-edge overflow using the rotated footprint", () => {
      expect(rules({ fixtures: [fx("plant.large", -1, 0)] })).toMatchObject({
        code: "layout_out_of_bounds",
      });
      // desk.single at rotation 0 is 2 wide: x = 10 fits in 12, x = 11 does not.
      expect(rules({ seats: [seat(1, 10, 3)] }).ok).toBe(true);
      expect(rules({ seats: [seat(1, 11, 3)] })).toMatchObject({ code: "layout_out_of_bounds" });
      // rotated 90 it is 2 tall: y = 5 leaves the chair at y = 7 (in), y = 6 puts the chair at 8 (out).
      expect(rules({ seats: [seat(1, 3, 5, 90)] }).ok).toBe(true);
      expect(rules({ seats: [seat(1, 3, 7, 90)] })).toMatchObject({ code: "layout_out_of_bounds" });
      expect(rules({ fixtures: [fx("door", 3, 7, 0)] })).toMatchObject({
        code: "layout_out_of_bounds",
      });
      expect(rules({ fixtures: [fx("door", 3, 6, 0)] }).ok).toBe(true);
    });

    it("refuses grid 0 and 65, accepts 1 and 64", () => {
      expect(rules({ w: 0 })).toMatchObject({ code: "layout_out_of_bounds" });
      expect(rules({ h: 0 })).toMatchObject({ code: "layout_out_of_bounds" });
      expect(rules({ w: 65 })).toMatchObject({ code: "layout_out_of_bounds" });
      expect(rules({ h: 65 })).toMatchObject({ code: "layout_out_of_bounds" });
      expect(rules({ w: 1, h: 1 }).ok).toBe(true);
      expect(rules({ w: 64, h: 64 }).ok).toBe(true);
    });

    it("refuses a floor zone outside the grid; accepts overlapping zones", () => {
      const zone = (x: number, y: number, w: number, h: number) => ({
        sprite: "floor.wood",
        x,
        y,
        w,
        h,
      });
      expect(rules({ floors: [zone(0, 0, 13, 8)] })).toMatchObject({
        code: "layout_out_of_bounds",
      });
      expect(rules({ floors: [zone(-1, 0, 2, 2)] })).toMatchObject({
        code: "layout_out_of_bounds",
      });
      expect(rules({ floors: [zone(0, 0, 0, 2)] })).toMatchObject({ code: "layout_out_of_bounds" });
      expect(rules({ floors: [zone(0, 0, 12, 8), zone(2, 2, 4, 4)] }).ok).toBe(true);
    });
  });

  describe("overlap", () => {
    it("refuses desk on desk, desk on wall, door on wall, rotated-footprint overlap", () => {
      expect(rules({ seats: [seat(1, 2, 2), seat(2, 3, 2)] })).toMatchObject({
        code: "layout_overlap",
      });
      expect(rules({ seats: [seat(1, 2, 2)], fixtures: [fx("wall.top", 3, 2)] })).toMatchObject({
        code: "layout_overlap",
      });
      expect(rules({ fixtures: [fx("wall.top", 3, 2), fx("door", 3, 1)] })).toMatchObject({
        code: "layout_overlap",
      });
      // desk at 90 covers (2,2) and (2,3); a plant on (2,3) collides, which a 2x1 footprint would miss.
      expect(
        rules({ seats: [seat(1, 2, 2, 90)], fixtures: [fx("plant.large", 2, 3)] }),
      ).toMatchObject({ code: "layout_overlap" });
    });

    it("accepts label.sign twice on a free tile", () => {
      expect(rules({ fixtures: [fx("label.sign", 4, 4), fx("label.sign", 4, 4)] }).ok).toBe(true);
    });
  });

  describe("fixture on a desk", () => {
    const desk = (rotation = 0) => seat(1, 2, 2, rotation);

    it("prop.mug on either tile of an s desk gives layout_fixture_on_desk", () => {
      for (const x of [2, 3]) {
        expect(rules({ seats: [desk()], fixtures: [fx("prop.mug", x, 2)] })).toEqual({
          ok: false,
          code: "layout_fixture_on_desk",
        });
      }
    });

    it("prop on the second tile of an e (1x2) desk gives layout_fixture_on_desk", () => {
      expect(rules({ seats: [desk(90)], fixtures: [fx("prop.mug", 2, 3)] })).toMatchObject({
        code: "layout_fixture_on_desk",
      });
    });

    it("a prop next to a desk, and on its chair tile, is allowed", () => {
      expect(rules({ seats: [desk()], fixtures: [fx("prop.mug", 4, 2)] }).ok).toBe(true);
      expect(rules({ seats: [desk()], fixtures: [fx("prop.mug", 2, 3)] }).ok).toBe(true);
      expect(rules({ seats: [desk(90)], fixtures: [fx("prop.mug", 3, 3)] }).ok).toBe(true);
    });

    it("a blocking plant on a desk is still layout_overlap (rule order)", () => {
      expect(rules({ seats: [desk()], fixtures: [fx("plant.large", 2, 2)] })).toMatchObject({
        code: "layout_overlap",
      });
    });

    it("validateLayoutSave with a prop on a desk returns layout_fixture_on_desk", () => {
      expect(code(save({ fixtures: [fx("prop.mug", 2, 2)] }))).toBe("layout_fixture_on_desk");
    });

    it("fixturesOnDesks returns exactly the offending fixture indices", () => {
      const input = {
        w: 12,
        h: 8,
        floors: [],
        seats: [desk()],
        fixtures: [
          fx("prop.mug", 0, 0),
          fx("prop.mug", 3, 2),
          fx("label.sign", 4, 4),
          fx("prop.mug", 2, 2),
        ],
      };
      expect(fixturesOnDesks(input)).toEqual([1, 3]);
      expect(fixturesOnDesks({ ...input, fixtures: [] })).toEqual([]);
    });
  });

  describe("chair", () => {
    it("refuses a chair outside the room for each of the 4 directions", () => {
      const cases: [number, number, number, Rotation][] = [
        [2, 7, 0, 0], // facing s: chair below the bottom edge
        [2, 0, 0, 180], // facing n: chair above the top edge
        [11, 3, 90, 90], // facing e: chair beyond the right edge
        [0, 3, 90, 270], // facing w: chair left of the left edge
      ];
      for (const [x, y, , rotation] of cases) {
        expect(rules({ seats: [seat(1, x, y, rotation)] }), `${rotation}`).toMatchObject({
          code: "layout_out_of_bounds",
        });
      }
    });

    it("refuses a chair on a wall and two seats sharing a chair tile", () => {
      // seat at (2,2) rotation 0 has its chair at (2,3).
      expect(rules({ seats: [seat(1, 2, 2)], fixtures: [fx("wall.top", 2, 3)] })).toMatchObject({
        code: "layout_overlap",
      });
      // a second desk facing north at (2,4) has its chair at (2,3) too.
      expect(rules({ seats: [seat(1, 2, 2), seat(2, 2, 4, 180)] })).toMatchObject({
        code: "layout_overlap",
      });
    });

    it("accepts a prop on a chair tile", () => {
      expect(rules({ seats: [seat(1, 2, 2)], fixtures: [fx("prop.mug", 2, 3)] }).ok).toBe(true);
    });
  });
});

describe("floorCellsWithinCap", () => {
  const zone = (w: number, h: number) => ({ sprite: "floor.wood", x: 0, y: 0, w, h });

  it("accepts exactly twice the grid area", () => {
    expect(floorCellsWithinCap([zone(12, 8), zone(12, 8)], 12, 8)).toBe(true);
  });

  it("refuses one cell above twice the grid area", () => {
    expect(floorCellsWithinCap([zone(12, 8), zone(12, 8), zone(1, 1)], 12, 8)).toBe(false);
  });

  it("refuses 64 full-grid zones", () => {
    expect(
      floorCellsWithinCap(
        Array.from({ length: 64 }, () => zone(64, 64)),
        64,
        64,
      ),
    ).toBe(false);
  });

  it("accepts one full-grid zone", () => {
    expect(floorCellsWithinCap([zone(12, 8)], 12, 8)).toBe(true);
  });
});

describe("validateLayoutSave floor and version caps", () => {
  const zone = (w: number, h: number, x = 0, y = 0) => ({ sprite: "floor.wood", x, y, w, h });
  const field = (body: unknown) => {
    const r = validateLayoutSave(body);
    return r.ok ? "ok" : "field" in r ? `${r.code}:${r.field}` : r.code;
  };

  it("accepts baseVersion 2147483647, refuses 2147483648", () => {
    expect(field(save({ baseVersion: 2_147_483_647 }))).toBe("ok");
    expect(field(save({ baseVersion: 2_147_483_648 }))).toBe("invalid_request:baseVersion");
  });

  it("refuses 64 full-grid zones on a 64 x 64 grid with invalid_request, field floors", () => {
    const floors = Array.from({ length: 64 }, () => zone(64, 64));
    expect(field(save({ w: 64, h: 64, floors, seats: [], fixtures: [] }))).toBe(
      "invalid_request:floors",
    );
  });

  it("accepts exactly twice the grid area, refuses one cell more", () => {
    const twice = [zone(12, 8), zone(12, 8)];
    expect(field(save({ floors: twice, seats: [], fixtures: [] }))).toBe("ok");
    const more = [...twice, zone(1, 1)];
    expect(field(save({ floors: more, seats: [], fixtures: [] }))).toBe("invalid_request:floors");
  });

  it("an out-of-bounds zone over the cap still returns layout_out_of_bounds", () => {
    const floors = [...Array.from({ length: 10 }, () => zone(12, 8)), zone(13, 8)];
    expect(field(save({ floors, seats: [], fixtures: [] }))).toBe("layout_out_of_bounds");
  });
});

describe("footprint lookup", () => {
  const lookup =
    (sizes: Record<string, [number, number]>): FootprintLookup =>
    (k) =>
      sizes[k] ?? null;

  it("footprintAt swaps a 3x1 lookup at 90 and 270, not at 0 and 180; null when the rotation has no frame or the lookup has no entry", () => {
    const l = lookup({ "table.meeting": [3, 1], door: [3, 1] });
    expect(footprintAt("table.meeting", 0, l)).toEqual([3, 1]);
    expect(footprintAt("door", 90, l)).toEqual([1, 3]);
    expect(footprintAt("door", 270, l)).toEqual([1, 3]);
    expect(footprintAt("door", 180, l)).toEqual([3, 1]);
    expect(footprintAt("nope", 0, l)).toBeNull();
    expect(footprintAt("plant.large", 0, l)).toBeNull();
  });

  it("sized rules: plant.large at 2x2 turns two diagonal plants into layout_overlap", () => {
    const fixtures = [fx("plant.large", 0, 0), fx("plant.large", 1, 1)];
    expect(rules({ fixtures }).ok).toBe(true);
    const big = lookup({ "plant.large": [2, 2] });
    expect(checkLayoutRules({ w: 12, h: 8, floors: [], seats: [], fixtures }, big)).toEqual({
      ok: false,
      code: "layout_overlap",
    });
  });

  it("sized rules: table.meeting at 4x1 rotated 90 near the bottom edge gives layout_out_of_bounds; at the registry size it passes", () => {
    const fixtures = [fx("table.meeting", 0, 5, 90)];
    const l = lookup({ "table.meeting": [4, 1] });
    expect(checkLayoutRules({ w: 12, h: 8, floors: [], seats: [], fixtures }, l)).toEqual({
      ok: false,
      code: "layout_out_of_bounds",
    });
    expect(rules({ fixtures: [fx("table.meeting", 0, 5)] }).ok).toBe(true);
  });

  it("sized rules: prop.mug at 2x1 left of a desk gives layout_fixture_on_desk; fixturesOnDesks with the lookup returns its index", () => {
    const seats = [seat(1, 4, 4)];
    const fixtures = [fx("prop.mug", 3, 4)];
    const l = lookup({ "prop.mug": [2, 1], "desk.single": [2, 1] });
    expect(rules({ seats, fixtures }).ok).toBe(true);
    expect(fixturesOnDesks({ w: 12, h: 8, floors: [], seats, fixtures }, l)).toEqual([0]);
    expect(checkLayoutRules({ w: 12, h: 8, floors: [], seats, fixtures }, l)).toEqual({
      ok: false,
      code: "layout_fixture_on_desk",
    });
  });

  it("sized rules: a shrunk table.meeting (1x1) in the last column passes with the lookup and fails with the registry", () => {
    const fixtures = [fx("table.meeting", 11, 0)];
    const l = lookup({ "table.meeting": [1, 1] });
    expect(checkLayoutRules({ w: 12, h: 8, floors: [], seats: [], fixtures }, l).ok).toBe(true);
    expect(rules({ fixtures })).toEqual({ ok: false, code: "layout_out_of_bounds" });
  });

  it("a lookup returning null for a placed key gives layout_unknown_sprite", () => {
    const r = checkLayoutRules(
      { w: 12, h: 8, floors: [], seats: [], fixtures: [fx("plant.large", 0, 0)] },
      () => null,
    );
    expect(r).toEqual({ ok: false, code: "layout_unknown_sprite" });
  });

  it("registryFootprints gives the registry size at rotation 0, null for an unknown key", () => {
    expect(registryFootprints("table.meeting")).toEqual([3, 2]);
    expect(registryFootprints("nope")).toBeNull();
  });
});

describe("parseLayoutSave", () => {
  const parse = (body: unknown) => {
    const r = parseLayoutSave(body);
    return r.ok ? "ok" : r.code;
  };

  it("accepts an overlap, an item out of bounds and a fixture on a desk", () => {
    expect(parse(save({ fixtures: [fx("table.meeting", 0, 0), fx("table.meeting", 1, 0)] }))).toBe(
      "ok",
    );
    expect(parse(save({ fixtures: [fx("table.meeting", 11, 7)] }))).toBe("ok");
    expect(parse(save({ fixtures: [fx("prop.mug", 2, 2)] }))).toBe("ok");
  });

  it("still refuses shape (400), unknown sprite, bad rotation, zone out of bounds, grid 65 (422) and the floor cap (400 floors)", () => {
    expect(parse(null)).toBe("invalid_request");
    expect(parse(save({ fixtures: [fx("nope", 0, 0)] }))).toBe("layout_unknown_sprite");
    expect(parse(save({ fixtures: [fx("plant.large", 0, 0, 45)] }))).toBe("layout_bad_rotation");
    expect(parse(save({ floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 13, h: 8 }] }))).toBe(
      "layout_out_of_bounds",
    );
    expect(parse(save({ w: 65 }))).toBe("layout_out_of_bounds");
    const full = { sprite: "floor.wood", x: 0, y: 0, w: 12, h: 8 };
    expect(parse(save({ floors: Array.from({ length: 3 }, () => full) }))).toBe("invalid_request");
  });

  it("validateLayoutSave without a lookup returns what it returned before", () => {
    expect(code(save({ fixtures: [fx("table.meeting", 11, 7)] }))).toBe("layout_out_of_bounds");
    expect(code(save({ fixtures: [fx("prop.mug", 2, 2)] }))).toBe("layout_fixture_on_desk");
    expect(code(save({ fixtures: [fx("plant.large", 0, 0), fx("plant.large", 0, 0)] }))).toBe(
      "layout_overlap",
    );
    expect(code(save())).toBe("ok");
  });
});

describe("SIM-042 built-in items", () => {
  const NEW_KEYS = [
    "bin.trash",
    "chart.flip",
    "clock.wall",
    "cooler.water",
    "lamp.desk",
    "screen.projector",
  ];

  it("bin.trash, chart.flip, cooler.water, lamp.desk accept 0/90/180/270", () => {
    for (const key of ["bin.trash", "chart.flip", "cooler.water", "lamp.desk"]) {
      for (const rotation of [0, 90, 180, 270]) {
        expect(rules({ fixtures: [fx(key, 4, 4, rotation)] }), `${key} ${rotation}`).toEqual({
          ok: true,
        });
      }
    }
  });

  it("n/s-only items refuse 90 and 270 with layout_bad_rotation, accept 0 and 180", () => {
    for (const key of ["clock.wall", "screen.projector"]) {
      for (const rotation of [0, 180]) {
        expect(rules({ fixtures: [fx(key, 4, 4, rotation)] }), `${key} ${rotation}`).toEqual({
          ok: true,
        });
      }
      for (const rotation of [90, 270]) {
        expect(rules({ fixtures: [fx(key, 4, 4, rotation)] }), `${key} ${rotation}`).toEqual({
          ok: false,
          code: "layout_bad_rotation",
        });
      }
    }
    // a mixed layout is refused whole
    expect(rules({ fixtures: [fx("clock.wall", 1, 1, 180), fx("clock.wall", 5, 5, 90)] })).toEqual({
      ok: false,
      code: "layout_bad_rotation",
    });
  });

  it("screen.projector is 2x1 at 0/180 and 1x2 at 90/270; the others are 1x1", () => {
    const at = (k: string, r: Rotation) => footprintAt(k, r, registryFootprints);
    expect([0, 180].map((r) => at("screen.projector", r as Rotation))).toEqual([
      [2, 1],
      [2, 1],
    ]);
    expect([90, 270].map((r) => at("screen.projector", r as Rotation))).toEqual([
      [1, 2],
      [1, 2],
    ]);
    for (const key of NEW_KEYS.filter((k) => k !== "screen.projector")) {
      expect(at(key, 0), key).toEqual([1, 1]);
    }
  });

  it("clock.wall and screen.projector on wall.face cells give no overlap; cooler.water on one does", () => {
    const wall = [fx("wall.face", 3, 3), fx("wall.face", 4, 3)];
    expect(rules({ fixtures: [...wall, fx("clock.wall", 3, 3)] }).ok).toBe(true);
    expect(rules({ fixtures: [...wall, fx("screen.projector", 3, 3)] }).ok).toBe(true);
    expect(rules({ fixtures: [...wall, fx("cooler.water", 3, 3)] })).toEqual({
      ok: false,
      code: "layout_overlap",
    });
  });

  it("lamp.desk beside a desk saves; on a desk tile gives layout_fixture_on_desk", () => {
    const desk = seat(1, 2, 2);
    expect(rules({ seats: [desk], fixtures: [fx("lamp.desk", 4, 2)] }).ok).toBe(true);
    expect(rules({ seats: [desk], fixtures: [fx("lamp.desk", 2, 2)] })).toEqual({
      ok: false,
      code: "layout_fixture_on_desk",
    });
  });
});

describe("SIM-178 decor items", () => {
  it("all five keys save at rotation 0; picture.wall also at 90/180/270", () => {
    for (const key of ["rug", "picture.wall", "plant.cactus", "plant.tall", "counter.coffee"]) {
      expect(rules({ fixtures: [fx(key, 4, 4)] }).ok, key).toBe(true);
    }
    for (const rotation of [90, 180, 270]) {
      expect(rules({ fixtures: [fx("picture.wall", 4, 4, rotation)] }).ok, `${rotation}`).toBe(
        true,
      );
    }
  });

  it("picture.wall on wall.face cells gives no overlap (like clock.wall)", () => {
    const wall = [fx("wall.face", 3, 3), fx("wall.face", 4, 3)];
    expect(rules({ fixtures: [...wall, fx("picture.wall", 3, 3)] }).ok).toBe(true);
    expect(rules({ fixtures: [...wall, fx("picture.wall", 4, 3, 90)] }).ok).toBe(true);
  });

  it("the rug overlaps table.coffee, sofa and a plant without layout_overlap", () => {
    for (const key of ["table.coffee", "sofa", "plant.large", "plant.cactus"]) {
      expect(rules({ fixtures: [fx(key, 4, 4), fx("rug", 4, 4)] }).ok, key).toBe(true);
    }
  });

  it("the rug on a desk tile gives layout_fixture_on_desk (D61 unchanged)", () => {
    expect(rules({ seats: [seat(1, 2, 2)], fixtures: [fx("rug", 2, 2)] })).toEqual({
      ok: false,
      code: "layout_fixture_on_desk",
    });
  });

  it("plant.cactus, plant.tall and counter.coffee on a blocking item give layout_overlap; a rug at the last column gives layout_out_of_bounds", () => {
    for (const key of ["plant.cactus", "plant.tall", "counter.coffee"]) {
      expect(rules({ fixtures: [fx("plant.large", 4, 4), fx(key, 4, 4)] }), key).toEqual({
        ok: false,
        code: "layout_overlap",
      });
    }
    expect(rules({ fixtures: [fx("rug", 11, 4)] })).toEqual({
      ok: false,
      code: "layout_out_of_bounds",
    });
  });
});

describe("SIM-255 tet decor", () => {
  const trees = ["decor.tet.dao", "decor.tet.mai"];
  const small = ["decor.tet.goat", "decor.tet.mam", "decor.tet.phao", "decor.tet.quat"];

  it("the six keys save at rotation 0", () => {
    const fixtures = [...trees, ...small].map((k, i) => fx(k, i * 2, 4));
    expect(code(save({ fixtures }))).toBe("ok");
  });

  it("mai and dao at x = w-1 or y = h-1 give layout_out_of_bounds; at w-2, h-2 they fit", () => {
    for (const k of trees) {
      for (const [x, y] of [
        [11, 0],
        [0, 7],
      ]) {
        expect(rules({ fixtures: [fx(k, x, y)] }), `${k} ${x},${y}`).toEqual({
          ok: false,
          code: "layout_out_of_bounds",
        });
      }
      expect(rules({ fixtures: [fx(k, 10, 6)] }).ok, k).toBe(true);
    }
  });

  it("a blocking item on any of the 4 tiles of mai or dao, or on a 1x1 item, gives layout_overlap", () => {
    const overlap = { ok: false, code: "layout_overlap" };
    for (const k of trees) {
      for (const [x, y] of [
        [4, 4],
        [5, 4],
        [4, 5],
        [5, 5],
      ]) {
        expect(
          rules({ fixtures: [fx(k, 4, 4), fx("plant.large", x, y)] }),
          `${k} ${x},${y}`,
        ).toEqual(overlap);
      }
      expect(rules({ fixtures: [fx(k, 4, 4), fx("plant.large", 6, 4)] }).ok, k).toBe(true);
    }
    for (const k of small) {
      expect(rules({ fixtures: [fx(k, 4, 4), fx("plant.large", 4, 4)] }), k).toEqual(overlap);
    }
  });
});

describe("SIM-255.1 tet decor", () => {
  const wall = ["decor.tet.caudoi", "decor.tet.lantern"];

  it("wall items save at all four rotations", () => {
    const fixtures = wall.flatMap((k, row) =>
      [0, 90, 180, 270].map((r, i) => fx(k, i * 2, 5 + row, r)),
    );
    expect(code(save({ fixtures }))).toBe("ok");
  });

  it("wall items on wall.face, wall.side.w, wall.side.e and wall.front do not overlap", () => {
    for (const k of wall) {
      for (const [tile, rotation] of [
        ["wall.face", 0],
        ["wall.side.w", 90],
        ["wall.side.e", 270],
        ["wall.front", 180],
      ] as const) {
        expect(
          rules({ fixtures: [fx(tile, 4, 4), fx(k, 4, 4, rotation)] }).ok,
          `${k} on ${tile}`,
        ).toBe(true);
      }
    }
  });

  it("another item on banhchung gives layout_overlap; both floors validate as zones", () => {
    expect(rules({ fixtures: [fx("decor.tet.banhchung", 4, 4), fx("plant.large", 4, 4)] })).toEqual(
      { ok: false, code: "layout_overlap" },
    );
    const floors = [
      { sprite: "floor.tet.red", x: 0, y: 0, w: 6, h: 8 },
      { sprite: "floor.tet.blossom", x: 6, y: 0, w: 6, h: 8 },
    ];
    expect(code(save({ floors }))).toBe("ok");
    expect(rules({ floors }).ok).toBe(true);
  });
});

describe("SIM-250 xmas decor", () => {
  const keys = [
    "decor.xmas.santa",
    "decor.xmas.snowman",
    "decor.xmas.snowqueen",
    "decor.xmas.tree",
  ];

  it("the four keys save at rotation 0", () => {
    const fixtures = keys.map((k, i) => fx(k, i * 2, 4));
    expect(code(save({ fixtures }))).toBe("ok");
  });

  it("the tree at x = w-1 or y = h-1 gives layout_out_of_bounds; at w-2, h-2 it fits", () => {
    expect(rules({ fixtures: [fx("decor.xmas.tree", 11, 0)] })).toEqual({
      ok: false,
      code: "layout_out_of_bounds",
    });
    expect(rules({ fixtures: [fx("decor.xmas.tree", 0, 7)] })).toEqual({
      ok: false,
      code: "layout_out_of_bounds",
    });
    expect(rules({ fixtures: [fx("decor.xmas.tree", 10, 6)] }).ok).toBe(true);
  });

  it("a blocking item on any of the tree's 4 tiles or on a figure gives layout_overlap", () => {
    for (const [x, y] of [
      [4, 4],
      [5, 4],
      [4, 5],
      [5, 5],
    ]) {
      expect(
        rules({ fixtures: [fx("decor.xmas.tree", 4, 4), fx("plant.large", x, y)] }),
        `${x},${y}`,
      ).toEqual({
        ok: false,
        code: "layout_overlap",
      });
    }
    expect(rules({ fixtures: [fx("decor.xmas.tree", 4, 4), fx("plant.large", 6, 4)] }).ok).toBe(
      true,
    );
    for (const key of keys.slice(0, 3)) {
      expect(rules({ fixtures: [fx(key, 2, 2), fx("plant.large", 2, 2)] }), key).toEqual({
        ok: false,
        code: "layout_overlap",
      });
    }
  });
});

describe("checkLayoutRules per seat shape", () => {
  const DESK: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
  const CHAIR: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
  const base = (over: Partial<LayoutRulesInput> = {}): LayoutRulesInput => ({
    w: 12,
    h: 8,
    floors: [],
    seats: [],
    fixtures: [],
    ...over,
  });
  const code = (l: LayoutRulesInput) => {
    const r = checkLayoutRules(l);
    return r.ok ? "ok" : r.code;
  };

  it("desk-only seat: spot off the grid is out of bounds; spot under a blocking fixture or another spot overlaps", () => {
    const d = (n: number, x: number, y: number) => ({ ...seat(n, x, y), shape: DESK });
    expect(code(base({ seats: [d(1, 0, 7)] }))).toBe("layout_out_of_bounds");
    expect(code(base({ seats: [d(1, 0, 0)], fixtures: [fx("plant.large", 0, 1)] }))).toBe(
      "layout_overlap",
    );
    expect(code(base({ seats: [d(1, 0, 0), d(2, 0, 0)] }))).toBe("layout_overlap");
    expect(code(base({ seats: [d(1, 0, 0)] }))).toBe("ok");
  });

  it("chair-only seat: ok at the corners; a blocking fixture on its tile overlaps; a prop next to it is fine; never fixture on desk", () => {
    const c = (n: number, x: number, y: number, rotation = 0) => ({
      ...seat(n, x, y, rotation, "chair.office"),
      shape: CHAIR,
    });
    expect(code(base({ seats: [c(1, 0, 0), c(2, 11, 7, 90)] }))).toBe("ok");
    expect(code(base({ seats: [c(1, 3, 3)], fixtures: [fx("plant.large", 3, 3)] }))).toBe(
      "layout_overlap",
    );
    expect(code(base({ seats: [c(1, 3, 3)], fixtures: [fx("plant.large", 4, 3)] }))).toBe("ok");
    expect(code(base({ seats: [c(1, 3, 3), c(2, 3, 3)] }))).toBe("layout_overlap");
    // a non-blocking fixture may lie on the chair tile (no layout_fixture_on_desk)
    expect(code(base({ seats: [c(1, 3, 3)], fixtures: [fx("label.sign", 3, 3)] }))).toBe("ok");
  });

  it("a seat sprite must be the shape's anchor", () => {
    expect(code(base({ seats: [{ ...seat(1, 2, 2), shape: CHAIR }] }))).toBe(
      "layout_unknown_sprite",
    );
    expect(code(base({ seats: [{ ...seat(1, 2, 2, 0, "chair.office"), shape: DESK }] }))).toBe(
      "layout_unknown_sprite",
    );
    expect(code(base({ seats: [seat(1, 2, 2, 0, "chair.office")] }))).toBe("layout_unknown_sprite");
  });

  it("parseLayoutSave accepts a chair-group seat sprite and still refuses sofa and unknown", () => {
    const seatOf = (sprite: string) => ({ id: id(1), sprite, x: 1, y: 1, rotation: 0 });
    expect(parseLayoutSave(save({ seats: [seatOf("chair.office")] })).ok).toBe(true);
    expect(parseLayoutSave(save({ seats: [seatOf("sofa.two")] }))).toEqual({
      ok: false,
      code: "layout_unknown_sprite",
    });
    expect(parseLayoutSave(save({ seats: [seatOf("nope")] }))).toEqual({
      ok: false,
      code: "layout_unknown_sprite",
    });
  });
});

describe("validateLayoutSave with shapes", () => {
  const body = {
    baseVersion: 1,
    w: 6,
    h: 6,
    floors: [],
    seats: [
      {
        id: "00000000-0000-4000-8000-00000000000a",
        sprite: "chair.office",
        x: 2,
        y: 2,
        rotation: 0,
      },
    ],
    fixtures: [],
  };
  it("a chair-only seat passes with its shape and is layout_unknown_sprite without", () => {
    const shapes = {
      "00000000-0000-4000-8000-00000000000a": {
        mode: "chair" as const,
        deskKey: null,
        chairKey: "chair.office",
      },
    };
    expect(validateLayoutSave(body, undefined, shapes).ok).toBe(true);
    expect(validateLayoutSave(body)).toMatchObject({ ok: false, code: "layout_unknown_sprite" });
  });
});

describe("seatSetId on a layout save (SIM-112)", () => {
  const SET = "00000000-0000-4000-8000-0000000000c1";
  const withSet = (v: unknown) => save({ seats: [{ ...seat(1, 2, 2), seatSetId: v }] });

  it("a seat may carry seatSetId (canonical uuid); the output keeps it", () => {
    const r = validateLayoutSave(withSet(SET));
    expect(r.ok && r.value.seats[0]).toEqual({ ...seat(1, 2, 2), seatSetId: SET });
  });

  it("seatSetId null, a number, a non-canonical uuid, or a 7th key gives 400 field seats", () => {
    for (const v of [null, 5, "set-1", SET.toUpperCase()]) {
      expect(validateLayoutSave(withSet(v))).toEqual({
        ok: false,
        code: "invalid_request",
        field: "seats",
      });
    }
    const extra = save({ seats: [{ ...seat(1, 2, 2), seatSetId: SET, code: "x" }] });
    expect(validateLayoutSave(extra)).toMatchObject({ ok: false, field: "seats" });
  });

  it("seats without seatSetId parse to objects without the key (body unchanged)", () => {
    const r = validateLayoutSave(save());
    expect(r.ok && Object.keys(r.value.seats[0]!).sort()).toEqual([
      "id",
      "rotation",
      "sprite",
      "x",
      "y",
    ]);
  });

  it("seatPartsOf: the chair-only spot is its own tile; a desk-only seat keeps the chair tile as its stand spot", () => {
    const chair: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
    const desk: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
    const c = seatPartsOf(seat(1, 3, 3, 90, "chair.office"), chair, registryFootprints);
    expect(c?.spot).toMatchObject({ x: 3, y: 3, dir: "e", pose: "sit" });
    const d = seatPartsOf(seat(1, 3, 3), desk, registryFootprints);
    expect(d?.spot).toMatchObject({ x: 3, y: 4, pose: "stand" });
    expect(seatPartsOf(seat(1, 3, 3, 0, "nope"), desk, registryFootprints)).toBeNull();
  });
});

describe("parseLayoutSave defer (SIM-140.3)", () => {
  const body = (over: Record<string, unknown> = {}) => ({
    baseVersion: 0,
    w: 8,
    h: 8,
    floors: [],
    seats: [],
    fixtures: [],
    ...over,
  });
  const opts = { defer: isCustomKey };
  const parse = (b: unknown, o?: typeof opts) => parseLayoutSave(b, registrySpecs, o);
  const code = (r: ReturnType<typeof parse>) => (r.ok ? null : r.code);

  it("V1 defer lets custom floors and fixtures through; other rules stay", () => {
    const ok = body({
      fixtures: [{ sprite: "custom.4", x: 1, y: 1, rotation: 90 }],
      floors: [{ sprite: "custom.5", x: 0, y: 0, w: 2, h: 2 }],
    });
    expect(parse(ok, opts).ok).toBe(true);
    const oob = body({ floors: [{ sprite: "custom.5", x: 7, y: 7, w: 2, h: 2 }] });
    expect(code(parse(oob, opts))).toBe("layout_out_of_bounds");
    const rot = body({ fixtures: [{ sprite: "custom.4", x: 1, y: 1, rotation: 45 }] });
    expect(code(parse(rot, opts))).toBe("layout_bad_rotation");
    const many = body({
      floors: Array.from({ length: LAYOUT_LIMITS.floors + 1 }, () => ({
        sprite: "custom.5",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      })),
    });
    expect(code(parse(many, opts))).toBe("invalid_request");
  });

  it("V2 defer never covers seats or malformed keys", () => {
    const seatBody = body({
      seats: [{ id: id(1), sprite: "custom.1", x: 0, y: 0, rotation: 0 }],
    });
    expect(code(parse(seatBody, opts))).toBe("layout_unknown_sprite");
    const bad = body({ fixtures: [{ sprite: "custom.0", x: 0, y: 0, rotation: 0 }] });
    expect(code(parse(bad, opts))).toBe("layout_unknown_sprite");
  });

  it("V3 without defer a custom key is unknown, library bodies are unchanged", () => {
    const custom = body({ fixtures: [{ sprite: "custom.4", x: 1, y: 1, rotation: 0 }] });
    expect(code(parse(custom))).toBe("layout_unknown_sprite");
    const lib = body({ fixtures: [{ sprite: "plant.large", x: 1, y: 1, rotation: 0 }] });
    expect(parse(lib)).toEqual(parse(lib, opts));
    const unknown = body({ fixtures: [{ sprite: "nope", x: 1, y: 1, rotation: 0 }] });
    expect(parse(unknown)).toEqual(parse(unknown, opts));
    const rot = body({ fixtures: [{ sprite: "plant.large", x: 1, y: 1, rotation: 90 }] });
    expect(parse(rot)).toEqual(parse(rot, opts));
  });
});

describe("kiosk limit (SIM-218)", () => {
  it("one kiosk is ok; two give kiosk_limit (rules and save); a kiosk and a jukebox together are ok", () => {
    expect(rules({ fixtures: [fx("kiosk.lottery", 0, 0)] }).ok).toBe(true);
    expect(rules({ fixtures: [fx("kiosk.lottery", 0, 0), fx("jukebox", 3, 0)] }).ok).toBe(true);
    expect(rules({ fixtures: [fx("kiosk.lottery", 0, 0), fx("kiosk.lottery", 3, 0)] })).toEqual({
      ok: false,
      code: "kiosk_limit",
    });
    expect(code(save({ fixtures: [fx("kiosk.lottery", 0, 0), fx("kiosk.lottery", 3, 0)] }))).toBe(
      "kiosk_limit",
    );
    expect(code(save({ fixtures: [fx("kiosk.lottery", 0, 0)] }))).toBe("ok");
  });

  it("the kiosk rotates only to 0 (layout_bad_rotation at 90)", () => {
    expect(code(save({ fixtures: [{ ...fx("kiosk.lottery", 0, 0), rotation: 90 }] }))).toBe(
      "layout_bad_rotation",
    );
  });
});

describe("pet arena limit (SIM-263)", () => {
  it("one arena is ok; two give arena_limit (rules and save); an arena, a kiosk and a jukebox together are ok", () => {
    expect(rules({ fixtures: [fx("arena.pet", 0, 0)] }).ok).toBe(true);
    expect(
      rules({
        fixtures: [fx("arena.pet", 0, 0), fx("kiosk.lottery", 0, 4), fx("jukebox", 4, 4)],
      }).ok,
    ).toBe(true);
    expect(rules({ fixtures: [fx("arena.pet", 0, 0), fx("arena.pet", 4, 0)] })).toEqual({
      ok: false,
      code: "arena_limit",
    });
    expect(code(save({ fixtures: [fx("arena.pet", 0, 0), fx("arena.pet", 4, 0)] }))).toBe(
      "arena_limit",
    );
    expect(code(save({ fixtures: [fx("arena.pet", 0, 0)] }))).toBe("ok");
  });
});

describe("xì dách table limit (SIM-282)", () => {
  it("one table is ok; two give xidach_table_limit; a table, an arena, a kiosk and a jukebox together are ok", () => {
    expect(rules({ fixtures: [fx("table.xidach", 0, 0)] }).ok).toBe(true);
    const all = [
      fx("table.xidach", 0, 0),
      fx("arena.pet", 4, 0),
      fx("kiosk.lottery", 0, 4),
      fx("jukebox", 4, 4),
    ];
    expect(rules({ fixtures: all }).ok).toBe(true);
    const two = [fx("table.xidach", 0, 0), fx("table.xidach", 4, 0)];
    expect(rules({ fixtures: two })).toEqual({ ok: false, code: "xidach_table_limit" });
    expect(code(save({ fixtures: two }))).toBe("xidach_table_limit");
    expect(code(save({ fixtures: [fx("table.xidach", 0, 0)] }))).toBe("ok");
  });
});

describe("large xì dách set (SIM-302)", () => {
  const large = fx("table.xidach.large", 1, 1);
  const open = [
    [0, 0],
    [2, 0],
    [4, 0],
    [6, 0],
    [0, 1],
    [6, 1],
    [0, 3],
    [6, 3],
    [0, 4],
    [1, 4],
    [3, 4],
    [5, 4],
    [6, 4],
  ].map(([dx, dy]) => [1 + dx!, 1 + dy!] as const);
  const of = (over: Partial<LayoutRulesInput>) => {
    const r = checkLayoutRules({ w: 14, h: 10, floors: [], seats: [], fixtures: [], ...over });
    return r.ok ? "ok" : r.code;
  };

  it("one table per room, whichever kinds", () => {
    const old = (x: number, y: number) => fx("table.xidach", x, y);
    const set = (x: number, y: number) => fx("table.xidach.large", x, y);
    expect(of({ fixtures: [set(0, 0)] })).toBe("ok");
    expect(of({ fixtures: [old(0, 0), old(4, 0)] })).toBe("xidach_table_limit");
    expect(of({ fixtures: [set(0, 0), set(7, 0)] })).toBe("xidach_table_limit");
    expect(of({ fixtures: [old(0, 7), set(0, 0)] })).toBe("xidach_table_limit");
  });

  it("refuses a rug, wall item, plant and door on every open tile", () => {
    for (const sprite of ["rug", "picture.wall", "plant.large", "door"]) {
      for (const [x, y] of open) {
        expect(of({ fixtures: [large, fx(sprite, x, y)] }), `${sprite} ${x},${y}`).toBe(
          "layout_overlap",
        );
      }
    }
  });

  it("refuses a desk and a seat's chair on an open tile", () => {
    // desk.single at rotation 0 is 2 x 1 with its chair on the row below.
    expect(of({ fixtures: [large], seats: [seat(1, 0, 5)] })).toBe("layout_overlap");
    expect(of({ fixtures: [large], seats: [seat(1, 8, 0)] })).toBe("ok");
    const chairOnly: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
    for (const [x, y] of open) {
      const chair = { ...seat(1, x, y, 0, "chair.office"), shape: chairOnly };
      expect(of({ fixtures: [large], seats: [chair] }), `${x},${y}`).toBe("layout_overlap");
    }
  });

  it("accepts the same items beside the set and a floor zone under it", () => {
    for (const sprite of ["rug", "picture.wall", "plant.large"]) {
      expect(of({ fixtures: [large, fx(sprite, 8, 1)] }), sprite).toBe("ok");
    }
    expect(
      of({ fixtures: [large], floors: [{ sprite: "floor.wood", x: 1, y: 1, w: 7, h: 5 }] }),
    ).toBe("ok");
  });

  it("an old table still takes a rug under it", () => {
    expect(of({ fixtures: [fx("table.xidach", 1, 1), fx("rug", 1, 1)] })).toBe("ok");
  });

  it("must lie inside the room with all 7 x 5 tiles", () => {
    expect(of({ fixtures: [fx("table.xidach.large", 8, 0)] })).toBe("layout_out_of_bounds");
    expect(of({ fixtures: [fx("table.xidach.large", 0, 6)] })).toBe("layout_out_of_bounds");
  });
});

describe("the Tết corner (SIM-297, SIM-308)", () => {
  const scene = (x: number, y: number) => fx("scene.tet", x, y);

  it("one scene or several are ok (rules and save); two that overlap are not", () => {
    expect(rules({ fixtures: [scene(0, 0)] }).ok).toBe(true);
    expect(code(save({ fixtures: [scene(0, 0)] }))).toBe("ok");
    const two = [scene(0, 0), scene(4, 0)];
    expect(rules({ fixtures: two }).ok).toBe(true);
    expect(code(save({ fixtures: two }))).toBe("ok");
    expect(rules({ fixtures: [scene(0, 0), scene(2, 1)] })).toEqual({
      ok: false,
      code: "layout_overlap",
    });
  });

  it("an item on any of its six tiles overlaps", () => {
    for (const x of [4, 5, 6])
      for (const y of [4, 5])
        expect(rules({ fixtures: [scene(4, 4), fx("plant.large", x, y)] }), `${x},${y}`).toEqual({
          ok: false,
          code: "layout_overlap",
        });
    expect(rules({ fixtures: [scene(4, 4), fx("plant.large", 7, 4)] }).ok).toBe(true);
  });

  it("is out of bounds at the last columns and the last row", () => {
    expect(rules({ fixtures: [scene(10, 0)] })).toEqual({
      ok: false,
      code: "layout_out_of_bounds",
    });
    expect(rules({ fixtures: [scene(0, 7)] })).toEqual({
      ok: false,
      code: "layout_out_of_bounds",
    });
    expect(rules({ fixtures: [scene(9, 6)] }).ok).toBe(true);
  });
});

describe("the Tết bamboo bench (SIM-300, SIM-308)", () => {
  const corner = (x: number, y: number) => fx("scene.tet", x, y);
  const bench = (x: number, y: number) => fx("scene.tet.bench", x, y);

  it("one bench saves", () => {
    expect(rules({ fixtures: [bench(0, 0)] }).ok).toBe(true);
    expect(code(save({ fixtures: [bench(0, 0)] }))).toBe("ok");
  });

  it("the Tết corner and the bench, in either order, and two benches are ok", () => {
    for (const two of [
      [corner(0, 0), bench(4, 0)],
      [bench(0, 0), corner(4, 0)],
      [bench(0, 0), bench(4, 0)],
    ]) {
      expect(rules({ fixtures: two }).ok).toBe(true);
      expect(code(save({ fixtures: two }))).toBe("ok");
    }
  });

  it("an item on a front-row tile of the bench overlaps", () => {
    for (const x of [4, 5, 6])
      expect(rules({ fixtures: [bench(4, 4), fx("plant.large", x, 5)] }), `${x}`).toEqual({
        ok: false,
        code: "layout_overlap",
      });
  });
});

describe("tug-of-war machine limit (SIM-292)", () => {
  /** A machine takes 2x1 tiles: five per row. */
  const machines = (n: number) =>
    Array.from({ length: n }, (_, k) => fx("machine.tug", (k % 5) * 2, Math.floor(k / 5)));

  it("ten machines are ok; eleven give tug_machine_limit (rules and save)", () => {
    expect(rules({ fixtures: machines(10) }).ok).toBe(true);
    expect(code(save({ fixtures: machines(10) }))).toBe("ok");
    expect(rules({ fixtures: machines(11) })).toEqual({ ok: false, code: "tug_machine_limit" });
    expect(code(save({ fixtures: machines(11) }))).toBe("tug_machine_limit");
  });

  it("machines do not use up the kiosk, arena, table or jukebox limit", () => {
    const others = [
      fx("kiosk.lottery", 0, 4),
      fx("arena.pet", 4, 4),
      fx("table.xidach", 8, 4),
      fx("jukebox", 0, 6),
    ];
    expect(rules({ fixtures: [...machines(10), ...others] }).ok).toBe(true);
  });
});

describe("jukebox limit (SIM-156)", () => {
  it("one jukebox is ok, two give jukebox_limit (basics and rules); a different music item is not counted", () => {
    expect(rules({ fixtures: [fx("jukebox", 0, 0)] }).ok).toBe(true);
    expect(rules({ fixtures: [fx("jukebox", 0, 0), fx("plant.large", 4, 4)] }).ok).toBe(true);
    expect(rules({ fixtures: [fx("jukebox", 0, 0), fx("jukebox", 3, 0)] })).toEqual({
      ok: false,
      code: "jukebox_limit",
    });
    expect(code(save({ fixtures: [fx("jukebox", 0, 0), fx("jukebox", 3, 0)] }))).toBe(
      "jukebox_limit",
    );
    expect(code(save({ fixtures: [fx("jukebox", 0, 0)] }))).toBe("ok");
  });
});
