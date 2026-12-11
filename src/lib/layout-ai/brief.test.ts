import { describe, expect, it } from "vitest";
import { briefText, buildBrief, itemRole } from "./brief";
import { roomFrame } from "./frame";
import { CATALOG, SEAT_SETS } from "./test-catalog";
import { registrySpecs } from "@/lib/sprites/item-spec";

const brief = () => buildBrief({ items: CATALOG, seatSets: SEAT_SETS });
const keys = (role: string) =>
  brief()
    .items.filter((i) => i.role === role)
    .map((i) => i.key);

describe("buildBrief", () => {
  it("hidden rows and hidden sets left out", () => {
    const b = brief();
    expect(b.items.map((i) => i.key)).not.toContain("sofa");
    expect(b.items.map((i) => i.key)).not.toContain("floor.sand");
    expect(b.seatSets.map((s) => s.name)).toEqual(["Standard", "Bench", "Stools"]);
  });

  it("roles from registry group: door, window, wall excluded, floor, furniture", () => {
    expect(keys("door")).toEqual(["door"]);
    expect(keys("window")).toEqual(["window.double", "window.single"]);
    expect(brief().items.map((i) => i.key)).not.toContain("wall.base");
    expect(brief().items.map((i) => i.key)).not.toContain("desk.single");
    expect(brief().items.map((i) => i.key)).not.toContain("chair.office");
    expect(keys("floor")).toContain("floor.wood");
    expect(keys("furniture")).toContain("table.coffee");
    expect(itemRole("wall.base", registrySpecs("wall.base")!)).toBe("wall");
    expect(itemRole("desk.single", registrySpecs("desk.single")!)).toBeNull();
  });

  it("custom.<n> furniture and floor rows offered (OQ-116)", () => {
    expect(keys("furniture")).toEqual(expect.arrayContaining(["custom.1", "custom.3"]));
    expect(keys("floor")).toContain("custom.2");
    expect(brief().items.find((i) => i.key === "custom.3")?.layer).toBe("wall");
  });

  it("facings from spec.rotations; non-directional → [s]", () => {
    const by = (k: string) => brief().items.find((i) => i.key === k)!;
    expect(by("table.coffee").facings).toEqual(["s"]);
    expect(by("bin.trash").facings).toEqual(["s", "e", "n", "w"]);
  });

  it("window.single fits all walls; window.double fits n/s only", () => {
    const by = (k: string) => brief().items.find((i) => i.key === k)!;
    expect(by("window.single").fitsWalls).toEqual(["n", "e", "s", "w"]);
    expect(by("window.double").fitsWalls).toEqual(["n", "s"]);
    expect(by("door").fitsWalls).toEqual(["n", "e", "s", "w"]);
    expect(by("table.coffee").fitsWalls).toEqual([]);
  });

  it("stable order with Vietnamese names; input order does not matter; inputs not mutated", () => {
    const items = [...CATALOG];
    const sets = [...SEAT_SETS];
    const copy = structuredClone({ items, sets });
    const a = buildBrief({ items, seatSets: sets });
    const b = buildBrief({ items: [...items].reverse(), seatSets: [...sets].reverse() });
    expect(b).toEqual(a);
    expect({ items, sets }).toEqual(copy);
    const furniture = a.items.filter((i) => i.role === "furniture").map((i) => i.name);
    expect(furniture).toEqual(
      [...furniture].sort((x, y) => x.localeCompare(y, "en", { sensitivity: "base" })),
    );
    expect(furniture).toContain("Cây xương rồng");
  });

  it("briefText inline snapshot with frame and minimum", () => {
    const small = buildBrief({
      items: CATALOG.filter((r) =>
        ["door", "window.double", "floor.wood", "plant.cactus"].includes(r.builtinKey),
      ),
      seatSets: SEAT_SETS,
    });
    expect(
      briefText(small, { frame: roomFrame(10, 8, true), minimum: { desk: 2, chair: 1, total: 3 } }),
    ).toMatchInlineSnapshot(`
      "Room: 10x8 tiles total, perimeter yes, wall thickness n2 e1 s1 w1
      Interior: x1 y2 w8 h5
      Minimum desks: desk 2, chair 1, total 3
      Seat sets:
      - "Standard" mode desk_chair default
      - "Bench" mode desk
      - "Stools" mode chair
      Items:
      - door "Door" group "door" role door size 1x2 layer wall blocks yes facings s,e,n,w walls n,e,s,w
      - window.double "Wide window" group "window" role window size 2x1 layer wall blocks yes facings s walls n,s
      - floor.wood "Wood floor" group "floor" role floor size 1x1 layer floor blocks no facings s walls -
      - plant.cactus "Cây xương rồng" group "plant" role furniture size 1x1 layer furniture blocks yes facings s walls -"
    `);
  });
});
