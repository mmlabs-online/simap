import { describe, expect, it } from "vitest";
import { briefText, buildBrief, itemRole } from "./brief";
import { roomFrame } from "./frame";
import { CATALOG, SEAT_SETS, row } from "./test-catalog";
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

  it("kiosk.lottery is never offered, even when shown in the palette (SIM-218)", () => {
    const kiosk = row("kiosk.lottery", "kiosk lottery", "games", 2, 1, { fixedSize: true });
    const b = buildBrief({ items: [...CATALOG, kiosk], seatSets: SEAT_SETS });
    expect(b.items.map((i) => i.key)).not.toContain("kiosk.lottery");
    expect(itemRole("kiosk.lottery", registrySpecs("kiosk.lottery")!)).toBeNull();
    expect(briefText(b, { frame: roomFrame(10, 8, true) })).not.toContain("kiosk.lottery");
  });

  it("arena.pet is never offered, even when shown in the palette (SIM-260)", () => {
    const arena = row("arena.pet", "arena pet", "games", 3, 2, { fixedSize: true });
    const b = buildBrief({ items: [...CATALOG, arena], seatSets: SEAT_SETS });
    expect(b.items.map((i) => i.key)).not.toContain("arena.pet");
    expect(itemRole("arena.pet", registrySpecs("arena.pet")!)).toBeNull();
    expect(briefText(b, { frame: roomFrame(10, 8, true) })).not.toContain("arena.pet");
  });

  it("table.xidach is never offered, even when shown in the palette (SIM-280)", () => {
    const table = row("table.xidach", "table xidach", "games", 3, 2, { fixedSize: true });
    const b = buildBrief({ items: [...CATALOG, table], seatSets: SEAT_SETS });
    expect(b.items.map((i) => i.key)).not.toContain("table.xidach");
    expect(itemRole("table.xidach", registrySpecs("table.xidach")!)).toBeNull();
    expect(briefText(b, { frame: roomFrame(10, 8, true) })).not.toContain("table.xidach");
  });

  it("table.xidach.large is never offered, even when shown in the palette (SIM-302)", () => {
    const table = row("table.xidach.large", "table xidach large", "games", 7, 5, {
      fixedSize: true,
    });
    const b = buildBrief({ items: [...CATALOG, table], seatSets: SEAT_SETS });
    expect(b.items.map((i) => i.key)).not.toContain("table.xidach.large");
    expect(itemRole("table.xidach.large", registrySpecs("table.xidach.large")!)).toBeNull();
    expect(briefText(b, { frame: roomFrame(10, 8, true) })).not.toContain("table.xidach");
  });

  it("machine.tug is never offered, even when shown in the palette (SIM-290)", () => {
    const machine = row("machine.tug", "machine tug", "games", 2, 1, { fixedSize: true });
    const b = buildBrief({ items: [...CATALOG, machine], seatSets: SEAT_SETS });
    expect(b.items.map((i) => i.key)).not.toContain("machine.tug");
    expect(itemRole("machine.tug", registrySpecs("machine.tug")!)).toBeNull();
    expect(briefText(b, { frame: roomFrame(10, 8, true) })).not.toContain("machine.tug");
  });

  it("decor.xmas.* items are never offered, even when shown in the palette (SIM-250)", () => {
    const xmas = ["santa", "snowman", "snowqueen", "tree"].map((k) =>
      row(
        `decor.xmas.${k}`,
        `decor xmas ${k}`,
        "decor",
        k === "tree" ? 2 : 1,
        k === "tree" ? 2 : 1,
      ),
    );
    const b = buildBrief({ items: [...CATALOG, ...xmas], seatSets: SEAT_SETS });
    for (const r of xmas) {
      expect(b.items.map((i) => i.key)).not.toContain(r.builtinKey);
      expect(itemRole(r.builtinKey, registrySpecs(r.builtinKey)!)).toBeNull();
    }
    expect(briefText(b, { frame: roomFrame(10, 8, true) })).not.toContain("decor.xmas");
  });

  it("decor.tet.* items are never offered, even when shown in the palette (SIM-255)", () => {
    const tet = ["dao", "goat", "mai", "mam", "phao", "quat"].map((k) => {
      const size = k === "dao" || k === "mai" ? 2 : 1;
      return row(`decor.tet.${k}`, `decor tet ${k}`, "decor", size, size);
    });
    const b = buildBrief({ items: [...CATALOG, ...tet], seatSets: SEAT_SETS });
    for (const r of tet) {
      expect(b.items.map((i) => i.key)).not.toContain(r.builtinKey);
      expect(itemRole(r.builtinKey, registrySpecs(r.builtinKey)!)).toBeNull();
    }
    expect(briefText(b, { frame: roomFrame(10, 8, true) })).not.toContain("decor.tet");
    // Christmas floors stay offered (the Tết floors are covered by the SIM-255.1 case below).
    expect(itemRole("floor.xmas.snow", registrySpecs("floor.xmas.snow")!)).toBe("floor");
  });

  it("the five SIM-255.1 items are never offered, even when shown in the palette", () => {
    const tet = (
      [
        ["decor.tet.banhchung", "decor"],
        ["decor.tet.caudoi", "decor"],
        ["decor.tet.lantern", "decor"],
        ["floor.tet.blossom", "floor"],
        ["floor.tet.red", "floor"],
      ] as const
    ).map(([key, group]) => row(key, key.replaceAll(".", " "), group, 1, 1));
    const b = buildBrief({ items: [...CATALOG, ...tet], seatSets: SEAT_SETS });
    for (const r of tet) {
      expect(b.items.map((i) => i.key)).not.toContain(r.builtinKey);
      expect(itemRole(r.builtinKey, registrySpecs(r.builtinKey)!)).toBeNull();
    }
    const text = briefText(b, { frame: roomFrame(10, 8, true) });
    expect(text).not.toContain("decor.tet");
    expect(text).not.toContain("floor.tet");
  });

  it("scene.tet is never offered, even when shown in the palette (SIM-297)", () => {
    const scene = row("scene.tet", "Tết corner", "decor", 3, 2);
    const b = buildBrief({ items: [...CATALOG, scene], seatSets: SEAT_SETS });
    expect(b.items.map((i) => i.key)).not.toContain("scene.tet");
    expect(itemRole("scene.tet", registrySpecs("scene.tet")!)).toBeNull();
    expect(briefText(b, { frame: roomFrame(10, 8, true) })).not.toContain("scene.tet");
  });

  it("scene.tet.bench is never offered, even when shown in the palette (SIM-300)", () => {
    const bench = row("scene.tet.bench", "Tết bamboo bench", "decor", 3, 2);
    const b = buildBrief({ items: [...CATALOG, bench], seatSets: SEAT_SETS });
    expect(b.items.map((i) => i.key)).not.toContain("scene.tet.bench");
    expect(itemRole("scene.tet.bench", registrySpecs("scene.tet.bench")!)).toBeNull();
    expect(briefText(b, { frame: roomFrame(10, 8, true) })).not.toContain("scene.tet.bench");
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

describe("buildBrief: Admin-created (custom) rows", () => {
  const furn = { custom: { kind: "furniture" as const, blocks: true, directional: false } };
  const build = (extra: ReturnType<typeof row>[]) =>
    buildBrief({ items: [...CATALOG, ...extra], seatSets: SEAT_SETS });

  it("hidden custom row is not offered, the same row shown is", () => {
    const hidden = build([row("custom.4", "Secret", "Work", 1, 1, { ...furn, hidden: true })]);
    expect(hidden.items.map((i) => i.key)).not.toContain("custom.4");
    const shown = build([row("custom.4", "Secret", "Work", 1, 1, furn)]);
    expect(shown.items.map((i) => i.key)).toContain("custom.4");
  });

  it("custom row is offered with its name, Admin group, size and role", () => {
    const by = (k: string) => brief().items.find((i) => i.key === k)!;
    expect(by("custom.1")).toMatchObject({
      name: "Standing desk",
      group: "Work",
      w: 2,
      h: 1,
      role: "furniture",
    });
    expect(by("custom.2")).toMatchObject({ name: "Neon floor", group: "Floors", role: "floor" });
  });

  it("custom row without custom columns is not offered and nothing throws", () => {
    const b = build([row("custom.5", "Broken", "Work", 1, 1)]);
    expect(b.items.map((i) => i.key)).not.toContain("custom.5");
  });

  it("a custom row keyed like a seat never gets a desk or chair role", () => {
    const b = build([row("custom.6", "Fake desk", "desk", 2, 1, { ...furn, kind: "seat" })]);
    const got = b.items.find((i) => i.key === "custom.6");
    expect(got?.role).not.toBe("desk");
    expect(got?.role).not.toBe("chair");
  });

  it("briefText line of a custom row has only name, group, size, layer, facings", () => {
    const small = buildBrief({
      items: CATALOG.filter((r) => r.builtinKey === "custom.1"),
      seatSets: [],
    });
    const line = briefText(small).split("\n").pop();
    expect(line).toBe(
      '- custom.1 "Standing desk" group "Work" role furniture size 2x1 layer furniture blocks yes facings s,e,n,w walls -',
    );
  });

  it("library items are unchanged by custom rows", () => {
    const libOnly = CATALOG.filter((r) => !r.builtinKey.startsWith("custom."));
    const without = buildBrief({ items: libOnly, seatSets: SEAT_SETS });
    const withCustom = brief();
    expect(withCustom.items.filter((i) => !i.key.startsWith("custom."))).toEqual(without.items);
  });
});
