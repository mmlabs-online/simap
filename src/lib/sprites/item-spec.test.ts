import { readFileSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import { LIBRARY_ITEMS, libraryItem } from "@/lib/map-items/library";
import type { MapItemKind } from "@/lib/map-items/types";
import {
  checkLayoutBasics,
  checkLayoutRulesSpec,
  type LayoutRulesInput,
} from "@/lib/validate/layout";
import { resolveFrameKey } from "./frame-key";
import { nextRotation } from "./rotations";
import {
  FIXTURE_GROUPS,
  catalogSpecs,
  customItemSpec,
  footprintAtSpec,
  footprintOfSpec,
  isCustomKey,
  nextRotationOf,
  registrySpecs,
  specsWithSizes,
  type ItemKind,
  type ItemSpec,
  type ItemSpecLookup,
} from "./item-spec";
import type { Rotation } from "./layout";
import { PLACEABLE_ENTRIES, REGISTRY } from "./registry";
import { parseStoredFloors, resolveLayout } from "./resolve-layout";
import { walkGrid } from "./walk-path";

const BASES: string[] = [
  ...new Set(PLACEABLE_ENTRIES.map(([key, e]) => (e.dir !== null ? key.slice(0, -2) : key))),
];
const ALL: readonly Rotation[] = [0, 90, 180, 270];
const LIB_ROWS = LIBRARY_ITEMS.map(({ builtinKey, w, h }) => ({ builtinKey, w, h }));

describe("registrySpecs", () => {
  it("registry invariant: every base has a frame, blocks and layer equal across its allowed rotations", () => {
    let seen = 0;
    for (const k of BASES) {
      const spec = registrySpecs(k);
      if (spec === null) continue;
      seen++;
      const rotations = spec.directional ? ALL : spec.rotations;
      for (const r of rotations) {
        const frame = resolveFrameKey(k, r);
        expect(frame, `${k} r${r}`).not.toBeNull();
        expect(REGISTRY[frame!].blocks, `${k} r${r} blocks`).toBe(spec.blocks);
        expect(REGISTRY[frame!].layer, `${k} r${r} layer`).toBe(spec.layer);
      }
      for (const r of spec.rotations) expect(resolveFrameKey(k, r), `${k} r${r}`).not.toBeNull();
    }
    expect(seen).toBe(BASES.length);
  });

  it("registrySpecs matches the library for all 106 rows", () => {
    expect(LIBRARY_ITEMS).toHaveLength(106);
    for (const row of LIBRARY_ITEMS) {
      const spec = registrySpecs(row.builtinKey)!;
      expect(spec, row.builtinKey).not.toBeNull();
      expect(spec).toMatchObject({
        w: row.w,
        h: row.h,
        group: row.group,
        directional: row.directional,
        kind: row.kind,
        libraryKey: row.builtinKey,
      });
      expect(libraryItem(row.builtinKey)).toBe(row);
    }
  });

  it("SIM-260 specs: arena.pet fixture, 3 x 2, blocking, not directional", () => {
    expect(registrySpecs("arena.pet")).toMatchObject({
      kind: "fixture",
      group: "games",
      w: 3,
      h: 2,
      blocks: true,
      directional: false,
    });
  });

  it("SIM-280 specs: table.xidach fixture, 3 x 2, blocking, not directional", () => {
    expect(registrySpecs("table.xidach")).toMatchObject({
      kind: "fixture",
      group: "games",
      w: 3,
      h: 2,
      blocks: true,
      directional: false,
    });
  });

  it("SIM-302 specs: table.xidach.large fixture, 7 x 5, blocking, not directional", () => {
    expect(registrySpecs("table.xidach.large")).toMatchObject({
      kind: "fixture",
      group: "games",
      w: 7,
      h: 5,
      blocks: true,
      directional: false,
    });
  });

  it("SIM-290 specs: machine.tug fixture, 2 x 1, blocking, not directional", () => {
    expect(registrySpecs("machine.tug")).toMatchObject({
      kind: "fixture",
      group: "games",
      w: 2,
      h: 1,
      blocks: true,
      directional: false,
    });
  });

  it("SIM-178 specs: rug fixture/floor layer/not blocking; picture.wall rotations [0,90,180,270]; counter.coffee blocks", () => {
    expect(registrySpecs("rug")).toMatchObject({ kind: "fixture", w: 2, h: 1, directional: false });
    expect(REGISTRY["rug"]).toMatchObject({ layer: "floor", blocks: false });
    expect(registrySpecs("picture.wall")).toMatchObject({ kind: "fixture", directional: true });
    expect(registrySpecs("picture.wall")!.rotations).toEqual([0, 90, 180, 270]);
    expect(registrySpecs("counter.coffee")).toMatchObject({ kind: "fixture", directional: false });
    expect(REGISTRY["counter.coffee"]!.blocks).toBe(true);
  });

  it("SIM-250 specs: the four decor.xmas keys are non-directional fixtures in group decor, furniture layer, blocking, shadowed; tree 2x2, figures 1x1", () => {
    for (const k of ["santa", "snowman", "snowqueen", "tree"]) {
      const key = `decor.xmas.${k}`;
      const tree = k === "tree";
      expect(registrySpecs(key), key).toMatchObject({
        kind: "fixture",
        group: "decor",
        directional: false,
        blocks: true,
        layer: "furniture",
        w: tree ? 2 : 1,
        h: tree ? 2 : 1,
        libraryKey: key,
      });
      expect(REGISTRY[key], key).toMatchObject({ layer: "furniture", blocks: true, shadow: true });
      expect(REGISTRY[key]!.tiles).toEqual(tree ? [2, 2] : [1, 1]);
    }
  });

  it("SIM-255 specs: non-directional fixtures, furniture layer, blocking, shadowed", () => {
    for (const k of ["dao", "goat", "mai", "mam", "phao", "quat"]) {
      const key = `decor.tet.${k}`;
      const size = k === "dao" || k === "mai" ? 2 : 1;
      expect(registrySpecs(key), key).toMatchObject({
        kind: "fixture",
        group: "decor",
        directional: false,
        blocks: true,
        layer: "furniture",
        w: size,
        h: size,
        libraryKey: key,
      });
      expect(REGISTRY[key], key).toMatchObject({ layer: "furniture", blocks: true, shadow: true });
      expect(REGISTRY[key]!.tiles).toEqual([size, size]);
    }
  });

  it("SIM-297 specs: scene.tet is a blocking 3x2 fixture, not directional; no shadow", () => {
    expect(registrySpecs("scene.tet")).toMatchObject({
      kind: "fixture",
      group: "decor",
      directional: false,
      blocks: true,
      layer: "furniture",
      rotations: [0],
      w: 3,
      h: 2,
    });
    expect(REGISTRY["scene.tet"]!.shadow).toBe(false);
  });

  it("SIM-300 specs: scene.tet.bench is a blocking 3x2 fixture, not directional; no shadow", () => {
    expect(registrySpecs("scene.tet.bench")).toMatchObject({
      kind: "fixture",
      group: "decor",
      directional: false,
      blocks: true,
      layer: "furniture",
      rotations: [0],
      w: 3,
      h: 2,
    });
    expect(REGISTRY["scene.tet.bench"]!.shadow).toBe(false);
  });

  it("SIM-255.1 specs: banhchung blocks; lantern and caudoi do not and take [0,90,180,270]; the floors are kind floor", () => {
    expect(registrySpecs("decor.tet.banhchung")).toMatchObject({
      kind: "fixture",
      group: "decor",
      directional: false,
      blocks: true,
      layer: "furniture",
      w: 1,
      h: 1,
    });
    for (const k of ["caudoi", "lantern"]) {
      expect(registrySpecs(`decor.tet.${k}`), k).toMatchObject({
        kind: "fixture",
        group: "decor",
        directional: true,
        blocks: false,
        layer: "furniture",
        rotations: [0, 90, 180, 270],
        w: 1,
        h: 1,
      });
    }
    for (const k of ["floor.tet.blossom", "floor.tet.red"]) {
      expect(registrySpecs(k), k).toMatchObject({ kind: "floor", blocks: false, w: 1, h: 1 });
    }
  });

  it("kind mapping", () => {
    expect(registrySpecs("desk.single")?.kind).toBe("seat");
    expect(registrySpecs("desk.pair")?.kind).toBe("seat");
    expect(registrySpecs("chair.office")?.kind).toBe("chair");
    expect(registrySpecs("floor.wood")?.kind).toBe("floor");
    for (const g of FIXTURE_GROUPS) {
      const base = BASES.find((k) => registrySpecs(k)?.group === g);
      expect(base, g).toBeDefined();
      expect(registrySpecs(base!)?.kind, g).toBe("fixture");
    }
    expect(registrySpecs("avatar.body.front")).toMatchObject({ kind: null });
    expect(registrySpecs("plant.large")?.rotations).toEqual([0]);
    expect(registrySpecs("clock.wall")?.rotations).toEqual([0, 180]);
    expect(registrySpecs("screen.projector")?.rotations).toEqual([0, 180]);
    expect(registrySpecs("desk.single")?.rotations).toEqual([0, 90, 180, 270]);
    expect(registrySpecs("desk.single")?.libraryKey).toBe("desk.single");
    expect(registrySpecs("desk.single.s")).toBeNull();
    expect(registrySpecs("fx.steam.0")).toBeNull();
    expect(registrySpecs("device.monitor.e.on")).toBeNull();
    expect(registrySpecs("nope")).toBeNull();
  });

  it("ItemKind equals MapItemKind", () => {
    expectTypeOf<ItemKind>().toEqualTypeOf<MapItemKind>();
  });
});

describe("catalogSpecs", () => {
  it("a row overrides w and h and keeps everything else from the registry", () => {
    const specs = catalogSpecs([{ builtinKey: "plant.large", w: 3, h: 2 }]);
    expect(specs("plant.large")).toEqual({ ...registrySpecs("plant.large"), w: 3, h: 2 });
  });

  it("a key without a row goes to the fallback, else null", () => {
    expect(catalogSpecs([])("plant.large")).toBeNull();
    expect(catalogSpecs([], registrySpecs)("plant.large")).toBe(registrySpecs("plant.large"));
  });

  it("a row whose key has no registry spec is null, even with a fallback", () => {
    const rows = [{ builtinKey: "custom.1", w: 1, h: 1 }];
    expect(catalogSpecs(rows)("custom.1")).toBeNull();
    expect(catalogSpecs(rows, () => custom({}))("custom.1")).toBeNull();
  });

  it("prototype keys are null", () => {
    const specs = catalogSpecs(LIB_ROWS, registrySpecs);
    expect(specs("__proto__")).toBeNull();
    expect(specs("constructor")).toBeNull();
    expect(registrySpecs("__proto__")).toBeNull();
    expect(registrySpecs("constructor")).toBeNull();
  });
});

describe("specsWithSizes", () => {
  it("is null when the size or the base is null, else the base spec with the size", () => {
    expect(specsWithSizes(() => null)("plant.large")).toBeNull();
    expect(specsWithSizes(() => [2, 2])("nope")).toBeNull();
    expect(specsWithSizes(() => [2, 3])("plant.large")).toEqual({
      ...registrySpecs("plant.large"),
      w: 2,
      h: 3,
    });
  });

  it("footprintOfSpec swaps w and h at 90 and 270", () => {
    const spec = custom({ w: 3, h: 2 });
    expect(footprintOfSpec(spec, 0)).toEqual([3, 2]);
    expect(footprintOfSpec(spec, 90)).toEqual([2, 3]);
    expect(footprintOfSpec(spec, 180)).toEqual([3, 2]);
    expect(footprintOfSpec(spec, 270)).toEqual([2, 3]);
  });
});

describe("validator, resolver and walk grid import no registry readers", () => {
  const FILES = [
    "src/lib/validate/layout.ts",
    "src/lib/sprites/resolve-layout.ts",
    "src/lib/sprites/walk-path.ts",
  ];
  const TOKENS =
    /\b(REGISTRY|PLACEABLE_ENTRIES|resolveFrameKey|spriteInfo|SPRITES|rotationAllowed)\b|from "(@\/lib\/sprites\/|\.\/)registry"/;

  it.each(FILES)("%s", (file) => {
    const code = readFileSync(file, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/export\s*(type\s*)?\{[^}]*\}\s*from\s*"[^"]*";/g, "");
    expect(code.split("\n").filter((l) => TOKENS.test(l))).toEqual([]);
  });
});

function custom(o: Partial<ItemSpec>): ItemSpec {
  return {
    w: 3,
    h: 2,
    kind: "fixture",
    group: "custom",
    directional: false,
    rotations: [0],
    blocks: true,
    layer: "furniture",
    libraryKey: null,
    ...o,
  };
}

describe("synthetic libraryKey: null entry", () => {
  const SYN = new Map<string, ItemSpec>([
    ["custom.1", custom({})],
    ["custom.2", custom({ blocks: false })],
    ["custom.3", custom({ directional: true, rotations: ALL })],
    ["custom.4", custom({ kind: "floor", layer: "floor", blocks: false, w: 1, h: 1 })],
  ]);
  const specs: ItemSpecLookup = (k) => SYN.get(k) ?? registrySpecs(k);
  const W = 10;
  const H = 8;
  const f = (sprite: string, x: number, y: number, rotation = 0) => ({ sprite, x, y, rotation });
  const layout = (
    fixtures: ReturnType<typeof f>[],
    seats: ReturnType<typeof f>[] = [],
    floors: LayoutRulesInput["floors"] = [],
  ): LayoutRulesInput => ({ w: W, h: H, floors, seats, fixtures });
  const code = (r: { ok: boolean } & { code?: string }) => (r.ok ? "ok" : r.code);

  describe("validate", () => {
    it("rotation 0 is ok; rotation 90 is refused for a non-directional item", () => {
      expect(code(checkLayoutRulesSpec(layout([f("custom.1", 0, 0)]), specs))).toBe("ok");
      expect(code(checkLayoutRulesSpec(layout([f("custom.1", 0, 0, 90)]), specs))).toBe(
        "layout_bad_rotation",
      );
      expect(code(checkLayoutBasics(layout([f("custom.1", 0, 0, 90)]), specs))).toBe(
        "layout_bad_rotation",
      );
    });

    it("a directional entry at 90 swaps its bounds", () => {
      expect(code(checkLayoutRulesSpec(layout([f("custom.3", W - 2, 0, 90)]), specs))).toBe("ok");
      // 3 x 2 would fit at (0, H - 2); 2 x 3 does not.
      expect(code(checkLayoutRulesSpec(layout([f("custom.3", 0, H - 2, 0)]), specs))).toBe("ok");
      expect(code(checkLayoutRulesSpec(layout([f("custom.3", 0, H - 2, 90)]), specs))).toBe(
        "layout_out_of_bounds",
      );
    });

    it("blocking overlaps; non-blocking does not", () => {
      const cab = f("cabinet.filing", 0, 0);
      expect(code(checkLayoutRulesSpec(layout([cab, f("custom.1", 0, 0)]), specs))).toBe(
        "layout_overlap",
      );
      expect(code(checkLayoutRulesSpec(layout([cab, f("custom.2", 0, 0)]), specs))).toBe("ok");
    });

    it("a fixture on a desk tile is refused", () => {
      const desk = f("desk.single", 4, 4);
      // A blocking item overlaps the desk first; a non-blocking one reaches the desk-tile rule.
      expect(code(checkLayoutRulesSpec(layout([f("custom.1", 4, 4)], [desk]), specs))).toBe(
        "layout_overlap",
      );
      expect(code(checkLayoutRulesSpec(layout([f("custom.2", 4, 4)], [desk]), specs))).toBe(
        "layout_fixture_on_desk",
      );
    });

    it("a fixture entry is never a seat", () => {
      const seat = f("custom.1", 0, 0);
      expect(code(checkLayoutBasics(layout([], [seat]), specs))).toBe("layout_unknown_sprite");
      expect(code(checkLayoutRulesSpec(layout([], [seat]), specs))).toBe("layout_unknown_sprite");
    });

    it("a floor entry is a floor zone; a fixture entry is not", () => {
      const zone = (sprite: string) => [{ sprite, x: 0, y: 0, w: 2, h: 2 }];
      expect(code(checkLayoutRulesSpec(layout([], [], zone("custom.4")), specs))).toBe("ok");
      expect(code(checkLayoutRulesSpec(layout([], [], zone("custom.1")), specs))).toBe(
        "layout_unknown_sprite",
      );
    });
  });

  describe("resolveLayout", () => {
    const room = { gridW: W, gridH: H, floorZones: null };
    const rows = (...list: ReturnType<typeof f>[]) => list.map((p, i) => ({ id: `f${i}`, ...p }));

    it("keeps a custom fixture and drops a second blocking one on top of it", () => {
      const r = resolveLayout(room, [], rows(f("custom.1", 1, 1), f("custom.1", 2, 1)), specs);
      expect(r.layout.fixtures.map((x) => x.id)).toEqual(["f0"]);
    });

    it("keeps a non-blocking one on top of a blocking one", () => {
      const r = resolveLayout(room, [], rows(f("custom.1", 1, 1), f("custom.2", 2, 1)), specs);
      expect(r.layout.fixtures.map((x) => x.id)).toEqual(["f0", "f1"]);
    });
  });

  describe("walkGrid", () => {
    const grid = (...list: ReturnType<typeof f>[]) =>
      walkGrid(
        {
          w: W,
          h: H,
          floors: [],
          seats: [],
          fixtures: list.map((p, i) => ({ id: `f${i}`, ...p, rotation: p.rotation as Rotation })),
        },
        specs,
      );
    const cells = (g: ReturnType<typeof grid>) =>
      Array.from(g.blocked).flatMap((b, i) => (b ? [`${i % W},${Math.floor(i / W)}`] : []));

    it("a blocking entry blocks its own cells", () => {
      expect(cells(grid(f("custom.1", 1, 1)))).toEqual(["1,1", "2,1", "3,1", "1,2", "2,2", "3,2"]);
    });

    it("a directional entry at 90 blocks the swapped footprint", () => {
      expect(cells(grid(f("custom.3", 5, 1, 90)))).toEqual([
        "5,1",
        "6,1",
        "5,2",
        "6,2",
        "5,3",
        "6,3",
      ]);
    });

    it("a non-blocking entry blocks nothing", () => {
      expect(cells(grid(f("custom.2", 1, 1)))).toEqual([]);
    });
  });

  describe("parseStoredFloors", () => {
    const raw = [{ sprite: "custom.4", x: 0, y: 0, w: 4, h: 4 }];
    it("keeps a custom floor with the lookup and falls back to the default without it", () => {
      expect(parseStoredFloors(raw, W, H, specs)).toEqual(raw);
      expect(parseStoredFloors(raw, W, H)).toEqual([
        { sprite: "floor.wood", x: 0, y: 0, w: W, h: H },
      ]);
    });
  });
});

describe("intended edge changes", () => {
  it("a registry-only key without a catalog row is refused at the sprite step at save (A1)", () => {
    // Before SIM-140.1 this save-mode check answered `layout_bad_rotation` (desk.pair has no row but a frame);
    // the sprite step now comes first because the lookup holds no spec for it. Valid layouts are unaffected.
    const r = checkLayoutRulesSpec(
      {
        w: 10,
        h: 8,
        floors: [],
        seats: [{ sprite: "desk.pair", x: 0, y: 0, rotation: 45 }],
        fixtures: [],
      },
      catalogSpecs(LIB_ROWS),
    );
    expect(r).toEqual({ ok: false, code: "layout_unknown_sprite" });
  });
});

describe("footprintAtSpec and nextRotationOf (SIM-140.2)", () => {
  const custom = (over: Partial<ItemSpec>): ItemSpec => ({
    w: 3,
    h: 2,
    kind: "fixture",
    group: "custom",
    directional: false,
    rotations: [0],
    blocks: true,
    layer: "furniture",
    libraryKey: null,
    ...over,
  });
  const lookup: ItemSpecLookup = (k) =>
    k === "c.plain"
      ? custom({})
      : k === "c.dir"
        ? custom({ directional: true, rotations: [0, 90, 180, 270] })
        : k === "c.ns"
          ? custom({ directional: true, rotations: [0, 180] })
          : registrySpecs(k);

  it("S1 footprintAtSpec: swaps at 90/270, refuses a rotation a directional item may not take, null when unknown", () => {
    expect(footprintAtSpec("c.plain", 0, lookup)).toEqual([3, 2]);
    expect(footprintAtSpec("c.plain", 90, lookup)).toEqual([2, 3]);
    for (const r of [0, 90, 180, 270] as const) {
      expect(footprintAtSpec("c.dir", r, lookup)).toEqual(r % 180 === 0 ? [3, 2] : [2, 3]);
    }
    expect(footprintAtSpec("c.ns", 180, lookup)).toEqual([3, 2]);
    expect(footprintAtSpec("c.ns", 90, lookup)).toBeNull();
    expect(footprintAtSpec("nope", 0, lookup)).toBeNull();
  });

  it("S2 nextRotationOf equals nextRotation for every registry spec", () => {
    let directional = 0;
    for (const key of LIBRARY_ITEMS.map((i) => i.builtinKey)) {
      const spec = registrySpecs(key)!;
      for (const r of [0, 90, 180, 270] as const) {
        if (spec.directional) {
          directional++;
          expect(nextRotationOf(spec, r), `${key} ${r}`).toBe(nextRotation(key, r));
        } else expect(nextRotationOf(spec, r)).toBe(0);
      }
    }
    expect(directional).toBeGreaterThan(40);
    expect(nextRotationOf(custom({ directional: true, rotations: [0, 90, 180, 270] }), 270)).toBe(
      0,
    );
  });
});

describe("SIM-252 sofa spec", () => {
  it("is directional with rotations [0,90,270], w 2 h 1, footprint 1x2 at 90 and 270, none at 180; frames sofa / sofa.e / sofa.w", () => {
    const spec = registrySpecs("sofa")!;
    expect([spec.directional, spec.rotations, spec.w, spec.h]).toEqual([true, [0, 90, 270], 2, 1]);
    expect(footprintAtSpec("sofa", 0, registrySpecs)).toEqual([2, 1]);
    expect(footprintAtSpec("sofa", 90, registrySpecs)).toEqual([1, 2]);
    expect(footprintAtSpec("sofa", 270, registrySpecs)).toEqual([1, 2]);
    expect(footprintAtSpec("sofa", 180, registrySpecs)).toBeNull();
    expect([0, 90, 270].map((r) => resolveFrameKey("sofa", r as Rotation))).toEqual([
      "sofa",
      "sofa.e",
      "sofa.w",
    ]);
  });
});

describe("custom items (SIM-140.3)", () => {
  const row = (builtinKey: string, kind: unknown, over: Record<string, unknown> = {}) =>
    ({
      builtinKey,
      w: 2,
      h: 1,
      custom: { kind, blocks: true, directional: false, ...over },
    }) as { builtinKey: string; w: number; h: number; custom: any };

  it("S3 furniture, wall and floor map to kind, layer and rotations", () => {
    const f = customItemSpec(row("custom.1", "furniture"));
    expect(f).toEqual({
      w: 2,
      h: 1,
      kind: "fixture",
      group: "custom",
      directional: false,
      rotations: [0],
      blocks: true,
      layer: "furniture",
      libraryKey: null,
    });
    const w = customItemSpec({
      builtinKey: "custom.2",
      w: 1,
      h: 3,
      custom: { kind: "wall", blocks: false, directional: true },
    });
    expect(w).toMatchObject({ kind: "fixture", layer: "wall", blocks: false, w: 1, h: 3 });
    expect(w?.rotations).toEqual([0, 90, 180, 270]);
    const fl = customItemSpec({
      builtinKey: "custom.3",
      w: 1,
      h: 1,
      custom: { kind: "floor", blocks: false, directional: false },
    });
    expect(fl).toMatchObject({ kind: "floor", layer: "floor", libraryKey: null });
  });

  it("S4 fails closed", () => {
    for (const key of ["plant.x", "custom.0", "custom.01", "custom.", "custom.1.2", "Custom.1"]) {
      expect(customItemSpec(row(key, "furniture")), key).toBeNull();
    }
    for (const kind of ["seat", "chair", "fixture", "", "__proto__", undefined, 1]) {
      expect(customItemSpec(row("custom.1", kind)), String(kind)).toBeNull();
    }
    const floor = (over: Record<string, unknown>, w = 1, h = 1) =>
      customItemSpec({ ...row("custom.1", "floor", over), w, h });
    expect(floor({ blocks: false })).not.toBeNull();
    expect(floor({ blocks: true })).toBeNull();
    expect(floor({ blocks: false, directional: true })).toBeNull();
    expect(floor({ blocks: false }, 2, 1)).toBeNull();
    expect(customItemSpec(row("custom.1", "wall", { blocks: "yes" }))).toBeNull();
    expect(customItemSpec(row("custom.1", "wall", { directional: null }))).toBeNull();
    expect(customItemSpec({ builtinKey: "custom.1", w: 1, h: 1 })).toBeNull();
  });

  it("S5 catalogSpecs: registry first, custom from its columns, else null, else fallback", () => {
    const lookup = catalogSpecs(
      [
        {
          builtinKey: "plant.large",
          w: 3,
          h: 3,
          custom: { kind: "wall", blocks: false, directional: true },
        },
        {
          builtinKey: "custom.1",
          w: 2,
          h: 1,
          custom: { kind: "furniture", blocks: true, directional: false },
        },
        { builtinKey: "custom.2", w: 1, h: 1 },
      ],
      registrySpecs,
    );
    expect(lookup("plant.large")).toMatchObject({ w: 3, h: 3, libraryKey: "plant.large" });
    expect(lookup("custom.1")).toMatchObject({ w: 2, libraryKey: null, layer: "furniture" });
    expect(lookup("custom.2")).toBeNull();
    expect(lookup("custom.3")).toBeNull();
    expect(lookup("desk.single")).toEqual(registrySpecs("desk.single"));
  });

  it("S6 isCustomKey", () => {
    for (const k of ["custom.1", "custom.999999999"]) expect(isCustomKey(k)).toBe(true);
    for (const k of ["custom.0", "custom.1000000000", "custom.01", "xcustom.1", "custom.1 "]) {
      expect(isCustomKey(k), k).toBe(false);
    }
  });

  it("S7 no registry key starts with custom.", () => {
    for (const [k] of PLACEABLE_ENTRIES) expect(k.startsWith("custom.")).toBe(false);
    for (const k of Object.keys(REGISTRY)) expect(k.startsWith("custom.")).toBe(false);
  });
});
