import { describe, expect, it } from "vitest";
import { deviceTypeKey } from "@/lib/device-types/name";
import { paletteEntries } from "@/lib/layout-editor/palette";
import { REGISTRY } from "@/lib/sprites/registry";
import { checkLayoutRules, footprintOf } from "@/lib/validate/layout";
import { isCustomKey } from "@/lib/sprites/item-spec";
import { LIBRARY_ITEMS, libraryItem, mapItemName } from "./library";
import { MAP_ITEM_LIMITS } from "./types";

const keys = LIBRARY_ITEMS.map((i) => i.builtinKey);

describe("map item library", () => {
  it("chair.public is a fixed-size 1 x 1 directional fixture in group seating (GAME-026)", () => {
    expect(libraryItem("chair.public")).toEqual({
      builtinKey: "chair.public",
      name: "chair public",
      group: "seating",
      w: 1,
      h: 1,
      kind: "fixture",
      directional: true,
      fixedSize: true,
    });
    expect(libraryItem("cabinet.filing")?.fixedSize).toBe(false);
  });

  it("kiosk.lottery is a fixed-size 2 x 1 (D214) non-directional blocking fixture in group games (SIM-218)", () => {
    expect(libraryItem("kiosk.lottery")).toEqual({
      builtinKey: "kiosk.lottery",
      name: "kiosk lottery",
      group: "games",
      w: 2,
      h: 1,
      kind: "fixture",
      directional: false,
      fixedSize: true,
    });
    expect(REGISTRY["kiosk.lottery"]!.blocks).toBe(true);
  });

  it("arena.pet is a fixed-size 3 x 2 non-directional blocking fixture in group games (SIM-260)", () => {
    expect(libraryItem("arena.pet")).toEqual({
      builtinKey: "arena.pet",
      name: "arena pet",
      group: "games",
      w: 3,
      h: 2,
      kind: "fixture",
      directional: false,
      fixedSize: true,
    });
    expect(REGISTRY["arena.pet"]!.blocks).toBe(true);
  });

  it("table.xidach is a fixed-size 3 x 2 non-directional blocking fixture in group games (SIM-280)", () => {
    expect(libraryItem("table.xidach")).toEqual({
      builtinKey: "table.xidach",
      name: "table xidach",
      group: "games",
      w: 3,
      h: 2,
      kind: "fixture",
      directional: false,
      fixedSize: true,
    });
    expect(REGISTRY["table.xidach"]!.blocks).toBe(true);
  });

  it("table.xidach.large is a fixed-size 7 x 5 non-directional blocking fixture in group games (SIM-302)", () => {
    expect(libraryItem("table.xidach.large")).toEqual({
      builtinKey: "table.xidach.large",
      name: "table xidach large",
      group: "games",
      w: 7,
      h: 5,
      kind: "fixture",
      directional: false,
      fixedSize: true,
    });
    expect(REGISTRY["table.xidach.large"]!.blocks).toBe(true);
    expect(MAP_ITEM_LIMITS.sizeMax).toBe(4);
  });

  it("machine.tug is a fixed-size 2 x 1 non-directional blocking fixture in group games (SIM-290)", () => {
    expect(libraryItem("machine.tug")).toEqual({
      builtinKey: "machine.tug",
      name: "machine tug",
      group: "games",
      w: 2,
      h: 1,
      kind: "fixture",
      directional: false,
      fixedSize: true,
    });
    expect(REGISTRY["machine.tug"]!.blocks).toBe(true);
  });

  it("LIBRARY_ITEMS is desk.single, the palette fixtures, the floors, then chair.office (106 rows)", () => {
    expect(LIBRARY_ITEMS).toHaveLength(106);
    expect(new Set(keys).size).toBe(106);
    expect(keys[0]).toBe("desk.single");
    expect(keys.slice(-5)).toEqual([
      "floor.xmas.holly.sparse",
      "floor.xmas.pine",
      "floor.xmas.plaid",
      "floor.xmas.snow",
      "chair.office",
    ]);
    expect(LIBRARY_ITEMS.filter((i) => i.kind === "fixture")).toHaveLength(80);
    expect(Object.isFrozen(LIBRARY_ITEMS)).toBe(true);
  });

  it("SIM-297: scene.tet is Tết corner, decor, 3x2, fixed size, not directional, between decor.xmas.tree and door", () => {
    expect(libraryItem("scene.tet")).toEqual({
      builtinKey: "scene.tet",
      name: "Tết corner",
      group: "decor",
      w: 3,
      h: 2,
      kind: "fixture",
      directional: false,
      fixedSize: true,
    });
    const i = keys.indexOf("scene.tet");
    expect(keys.slice(i - 1, i + 3)).toEqual([
      "decor.xmas.tree",
      "scene.tet",
      "scene.tet.bench",
      "door",
    ]);
  });

  it("SIM-300: scene.tet.bench is Tết bamboo bench, decor, 3x2, fixed size, not directional", () => {
    expect(libraryItem("scene.tet.bench")).toEqual({
      builtinKey: "scene.tet.bench",
      name: "Tết bamboo bench",
      group: "decor",
      w: 3,
      h: 2,
      kind: "fixture",
      directional: false,
      fixedSize: true,
    });
  });

  it("SIM-178 decor keys: rug 2x1, picture.wall 1x1 directional, plant.cactus/plant.tall/counter.coffee 1x1; all fixtures, resizable; names = mapItemName", () => {
    const want: [string, string, number, number, boolean][] = [
      ["rug", "rug", 2, 1, false],
      ["picture.wall", "picture", 1, 1, true],
      ["plant.cactus", "plant", 1, 1, false],
      ["plant.tall", "plant", 1, 1, false],
      ["counter.coffee", "counter", 1, 1, false],
    ];
    for (const [key, group, w, h, directional] of want) {
      expect(libraryItem(key), key).toEqual({
        builtinKey: key,
        name: mapItemName(key),
        group,
        w,
        h,
        kind: "fixture",
        directional,
        fixedSize: false,
      });
    }
    expect([REGISTRY["rug"]!.blocks, REGISTRY["rug"]!.layer]).toEqual([false, "floor"]);
    for (const k of ["plant.cactus", "plant.tall", "counter.coffee"]) {
      expect([REGISTRY[k]!.blocks, REGISTRY[k]!.shadow], k).toEqual([true, true]);
    }
    expect([REGISTRY["picture.wall.s"]!.tiles, REGISTRY["picture.wall.s"]!.blocks]).toEqual([
      null,
      false,
    ]);
  });

  it("SIM-250 xmas decor: santa/snowman/snowqueen 1x1 resizable, tree 2x2 fixed size; group decor; fixtures; names = mapItemName; order between decor.tet.quat and door", () => {
    const want: [string, number, number, boolean][] = [
      ["decor.xmas.santa", 1, 1, false],
      ["decor.xmas.snowman", 1, 1, false],
      ["decor.xmas.snowqueen", 1, 1, false],
      ["decor.xmas.tree", 2, 2, true],
    ];
    for (const [key, w, h, fixedSize] of want) {
      expect(libraryItem(key), key).toMatchObject({
        name: mapItemName(key),
        group: "decor",
        w,
        h,
        kind: "fixture",
        directional: false,
        fixedSize,
      });
    }
    const i = keys.indexOf("decor.xmas.santa");
    expect(keys.slice(i - 1, i + 5)).toEqual([
      "decor.tet.quat",
      "decor.xmas.santa",
      "decor.xmas.snowman",
      "decor.xmas.snowqueen",
      "decor.xmas.tree",
      "scene.tet",
    ]);
  });

  it("SIM-255 tet decor: dao and mai 2x2 fixed size, goat/mam/phao/quat 1x1 resizable; group decor; order between counter.coffee and decor.xmas.santa", () => {
    const want: [string, number, boolean][] = [
      ["decor.tet.dao", 2, true],
      ["decor.tet.goat", 1, false],
      ["decor.tet.mai", 2, true],
      ["decor.tet.mam", 1, false],
      ["decor.tet.phao", 1, false],
      ["decor.tet.quat", 1, false],
    ];
    for (const [key, size, fixedSize] of want) {
      expect(libraryItem(key), key).toEqual({
        builtinKey: key,
        name: mapItemName(key),
        group: "decor",
        w: size,
        h: size,
        kind: "fixture",
        directional: false,
        fixedSize,
      });
    }
    // Without the SIM-255.1 neighbours, the six stay together and in order.
    const older = keys.filter((k) => !/^decor\.tet\.(banhchung|caudoi|lantern)$/.test(k));
    const i = older.indexOf("decor.tet.dao");
    expect(older.slice(i - 1, i + 7)).toEqual([
      "counter.coffee",
      ...want.map(([key]) => key),
      "decor.xmas.santa",
    ]);
  });

  it("SIM-255.1: banhchung 1x1 resizable, lantern and caudoi 1x1 directional, two 1x1 floors; names and order", () => {
    const item = (key: string) => libraryItem(key);
    expect(item("decor.tet.banhchung")).toEqual({
      builtinKey: "decor.tet.banhchung",
      name: "decor tet banhchung",
      group: "decor",
      w: 1,
      h: 1,
      kind: "fixture",
      directional: false,
      fixedSize: false,
    });
    for (const k of ["caudoi", "lantern"]) {
      expect(item(`decor.tet.${k}`), k).toMatchObject({
        name: `decor tet ${k}`,
        group: "decor",
        w: 1,
        h: 1,
        kind: "fixture",
        directional: true,
      });
      expect(item(`decor.tet.${k}`)!.fixedSize, k).toBe(item("picture.wall")!.fixedSize);
    }
    for (const k of ["floor.tet.blossom", "floor.tet.red"]) {
      expect(item(k), k).toMatchObject({
        name: mapItemName(k),
        group: "floor",
        w: 1,
        h: 1,
        kind: "floor",
        directional: false,
        fixedSize: true,
      });
    }
    const around = (key: string) => keys.slice(keys.indexOf(key) - 1, keys.indexOf(key) + 2);
    expect(around("decor.tet.banhchung")).toEqual([
      "counter.coffee",
      "decor.tet.banhchung",
      "decor.tet.caudoi",
    ]);
    expect(around("decor.tet.lantern")).toEqual([
      "decor.tet.goat",
      "decor.tet.lantern",
      "decor.tet.mai",
    ]);
    expect(around("floor.tet.blossom")).toEqual([
      "floor.sky",
      "floor.tet.blossom",
      "floor.tet.red",
    ]);
  });

  it("SIM-135 library keys: 18 floor items, kind floor, 1x1, fixedSize, not directional, name = mapItemName(key)", () => {
    const added = LIBRARY_ITEMS.filter((i) =>
      /^floor\.(mint|sky|sand|peach|grey|xmas\.|newyear\.|winter\.)/.test(i.builtinKey),
    );
    expect(added).toHaveLength(18);
    for (const i of added) {
      expect([i.kind, i.group, i.w, i.h, i.fixedSize, i.directional], i.builtinKey).toEqual([
        "floor",
        "floor",
        1,
        1,
        true,
        false,
      ]);
      expect(i.name).toBe(mapItemName(i.builtinKey));
    }
    expect(LIBRARY_ITEMS.filter((i) => i.kind === "floor")).toHaveLength(24);
  });

  it("the seat and fixture keys equal the keys of paletteEntries()", () => {
    const own = LIBRARY_ITEMS.filter((i) => i.kind === "seat" || i.kind === "fixture").map(
      (i) => i.builtinKey,
    );
    expect(own).toEqual(paletteEntries().map((e) => e.sprite));
  });

  it('name is the key with . and _ as spaces ("wall t s", "window double", "floor carpet alt")', () => {
    expect(libraryItem("wall.t.s")!.name).toBe("wall t s");
    expect(libraryItem("window.double")!.name).toBe("window double");
    expect(libraryItem("floor.carpet.alt")!.name).toBe("floor carpet alt");
    expect(mapItemName("a_b.c")).toBe("a b c");
  });

  it("names are unique under deviceTypeKey and at most 60 chars; groups at most 40", () => {
    expect(new Set(LIBRARY_ITEMS.map((i) => deviceTypeKey(i.name))).size).toBe(106);
    for (const i of LIBRARY_ITEMS) {
      expect(i.name.length).toBeLessThanOrEqual(MAP_ITEM_LIMITS.name);
      expect(i.group.length).toBeGreaterThan(0);
      expect(i.group.length).toBeLessThanOrEqual(MAP_ITEM_LIMITS.group);
    }
  });

  it("size = footprintOf(key, 0) ?? 1x1; n and s frames have the same tiles for every directional item; all sizes 1..4 but the 7 x 5 xì dách set", () => {
    for (const i of LIBRARY_ITEMS) {
      expect([i.w, i.h]).toEqual(footprintOf(i.builtinKey, 0) ?? [1, 1]);
      expect(i.w).toBeGreaterThanOrEqual(MAP_ITEM_LIMITS.sizeMin);
      if (i.builtinKey !== "table.xidach.large") {
        expect(i.w).toBeLessThanOrEqual(MAP_ITEM_LIMITS.sizeMax);
        expect(i.h).toBeLessThanOrEqual(MAP_ITEM_LIMITS.sizeMax);
      }
      if (i.directional) {
        expect(footprintOf(i.builtinKey, 180)).toEqual(footprintOf(i.builtinKey, 0));
      }
    }
    expect([libraryItem("door")!.w, libraryItem("door")!.h]).toEqual([1, 2]);
    expect([libraryItem("table.meeting")!.w, libraryItem("table.meeting")!.h]).toEqual([3, 2]);
    expect(REGISTRY["prop.mug"]!.tiles).toBeNull();
    expect([libraryItem("prop.mug")!.w, libraryItem("prop.mug")!.h]).toEqual([1, 1]);
  });

  it("kind/directional/fixedSize: desk.single seat+fixed, door fixture+directional, floor.wood floor+fixed, chair.office chair+fixed+directional, prop.mug fixture", () => {
    const pick = (k: string) => {
      const i = libraryItem(k)!;
      return [i.kind, i.directional, i.fixedSize];
    };
    expect(pick("desk.single")).toEqual(["seat", true, true]);
    expect(pick("door")).toEqual(["fixture", true, false]);
    expect(pick("floor.wood")).toEqual(["floor", false, true]);
    expect(pick("chair.office")).toEqual(["chair", true, true]);
    expect(pick("prop.mug")).toEqual(["fixture", false, false]);
  });

  it("jukebox is a resizable 1 x 1 non-directional fixture in group music (SIM-153)", () => {
    const i = libraryItem("jukebox")!;
    expect([i.kind, i.group, i.w, i.h, i.directional, i.fixedSize]).toEqual([
      "fixture",
      "music",
      1,
      1,
      false,
      false,
    ]);
    expect(REGISTRY["jukebox"]!.blocks).toBe(true);
  });

  it("libraryItem returns null for avatar.body.front, device.pc, desk.pair and unknown keys", () => {
    for (const k of ["avatar.body.front", "device.pc", "desk.pair", "nope", "__proto__"]) {
      expect(libraryItem(k)).toBeNull();
    }
  });

  it("every key the layout validator accepts for a seat or fixture is a LIBRARY_ITEMS key", () => {
    const bases = new Set(
      Object.entries(REGISTRY).map(([k, e]) => (e.dir !== null ? k.slice(0, -2) : k)),
    );
    const known = new Set(keys);
    for (const sprite of bases) {
      const item = { sprite, x: 1, y: 1, rotation: 0 };
      const base = { w: 64, h: 64, floors: [], seats: [], fixtures: [] };
      for (const list of ["seats", "fixtures"] as const) {
        const r = checkLayoutRules({ ...base, [list]: [item] });
        if (r.ok || r.code !== "layout_unknown_sprite") expect(known.has(sprite)).toBe(true);
      }
    }
  });
});

describe("SIM-042 library keys", () => {
  it("six directional library fixtures with default name, group and size", () => {
    const want: Record<string, [string, number, number]> = {
      "bin.trash": ["bin", 1, 1],
      "chart.flip": ["chart", 1, 1],
      "clock.wall": ["clock", 1, 1],
      "cooler.water": ["cooler", 1, 1],
      "lamp.desk": ["lamp", 1, 1],
      "screen.projector": ["screen", 2, 1],
    };
    for (const [key, [group, w, h]] of Object.entries(want)) {
      const i = libraryItem(key)!;
      expect([i.name, i.group, i.w, i.h]).toEqual([mapItemName(key), group, w, h]);
      expect([i.kind, i.directional]).toEqual(["fixture", true]);
      for (const d of ["n", "e", "s", "w"])
        expect(REGISTRY[`${key}.${d}`], `${key}.${d}`).toBeDefined();
    }
  });

  it("L1 no library key starts with custom.", () => {
    for (const k of keys) {
      expect(k.startsWith("custom."), k).toBe(false);
      expect(isCustomKey(k), k).toBe(false);
    }
  });

  it("L2 list limit covers library + customMax + headroom", () => {
    expect(MAP_ITEM_LIMITS.customMax).toBe(200);
    expect(MAP_ITEM_LIMITS.list).toBeGreaterThanOrEqual(
      LIBRARY_ITEMS.length + MAP_ITEM_LIMITS.customMax + 100,
    );
  });
});

describe("SIM-252 sofa", () => {
  it("SIM-252: sofa stays one 2 x 1 fixture row in group sofa, now directional, resizable", () => {
    expect(libraryItem("sofa")).toMatchObject({
      builtinKey: "sofa",
      group: "sofa",
      w: 2,
      h: 1,
      kind: "fixture",
      directional: true,
      fixedSize: false,
    });
    expect(keys.filter((k) => k === "sofa")).toHaveLength(1);
  });
});
