import { describe, expect, it } from "vitest";
import { REGISTRY } from "@/lib/sprites/registry";
import { FIXTURE_GROUPS } from "@/lib/validate/layout";
import type { MapItemDto } from "@/lib/map-items/types";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import {
  catalogPalette,
  editorPaletteGroups,
  paletteEntries,
  paletteEntryKey,
  seatSetPalette,
  seatSetSwatch,
  seatSetSwatchEntries,
  switchOptions,
  toolPaletteKey,
} from "./palette";
import { toShapeRef } from "./seat-sets";
import { emptySetArt } from "@/lib/seat-sets/art";

describe("paletteEntries", () => {
  const entries = paletteEntries();

  it("palette has desk.single as the only seat entry and only base keys of FIXTURE_GROUPS; no floor/chair/avatar/overlay", () => {
    expect(entries.filter((e) => e.kind === "seat").map((e) => e.sprite)).toEqual(["desk.single"]);
    expect(entries[0].sprite).toBe("desk.single");
    const fixtures = entries.filter((e) => e.kind === "fixture");
    expect(fixtures.length).toBeGreaterThan(0);
    for (const e of fixtures) expect(FIXTURE_GROUPS).toContain(e.group);
    const groups = new Set(entries.map((e) => e.group));
    for (const g of ["floor", "chair", "avatar", "state", "device"])
      expect(groups.has(g)).toBe(false);
    // every fixture-group sprite of the registry is reachable
    const expected = new Set(
      Object.entries(REGISTRY)
        .filter(([, v]) => FIXTURE_GROUPS.includes(v.group) && v.variantOf === undefined)
        .map(([k, v]) => (v.dir !== null ? k.slice(0, -2) : k)),
    );
    expect(new Set(fixtures.map((e) => e.sprite))).toEqual(expected);
  });

  it("directional entries are listed once by base key (door, cabinet.filing)", () => {
    for (const base of ["door", "cabinet.filing"]) {
      const hits = entries.filter((e) => e.sprite === base);
      expect(hits).toHaveLength(1);
      expect(hits[0].directional).toBe(true);
    }
    expect(entries.some((e) => /\.[nesw]$/.test(e.sprite) && REGISTRY[e.sprite]?.dir)).toBe(false);
    expect(new Set(entries.map((e) => e.sprite)).size).toBe(entries.length);
  });
});

const art = { sprite: null, hasImage: false, imageVersion: 0 };
const row = (builtinKey: string, name: string, group: string, over: Partial<MapItemDto> = {}) =>
  ({
    builtinKey,
    name,
    group,
    w: 1,
    h: 1,
    hidden: false,
    kind: "fixture",
    directional: false,
    fixedSize: false,
    art: { n: art, e: art, s: art, w: art },
    ...over,
  }) as MapItemDto;

describe("catalogPalette", () => {
  it("lists fixture rows only (a seat row is ignored) and drops hidden rows", () => {
    const groups = catalogPalette([
      row("desk.single", "Desk", "Desks", { kind: "seat", fixedSize: true }),
      row("floor.wood", "Wood", "Floors", { kind: "floor" }),
      row("chair.office", "Chair", "Chairs", { kind: "chair" }),
      row("prop.mug", "Mug", "Props", { hidden: true }),
      row("desk.l", "L desk", "Desks", { kind: "seat", hidden: true }),
      row("plant.large", "Plant", "Props"),
    ]);
    expect(groups.flatMap((g) => g.entries.map((e) => e.sprite))).toEqual(["plant.large"]);
  });

  it("lists only the offered xì dách table, for both values, and not at all when that one is hidden", () => {
    const old = (over = {}) => row("table.xidach", "table xidach", "games", over);
    const large = (over = {}) => row("table.xidach.large", "table xidach large", "games", over);
    const keys = (rows: MapItemDto[], offered?: string) =>
      catalogPalette(rows, offered).flatMap((g) => g.entries.map((e) => e.sprite));
    expect(keys([old(), large()])).toEqual(["table.xidach.large"]);
    expect(keys([old(), large()], "table.xidach")).toEqual(["table.xidach"]);
    expect(keys([old(), large()], "table.xidach.large")).toEqual(["table.xidach.large"]);
    expect(keys([old(), large({ hidden: true })], "table.xidach.large")).toEqual([]);
    // An org that hid the old table still gets the new one.
    expect(keys([old({ hidden: true }), large()], "table.xidach.large")).toEqual([
      "table.xidach.large",
    ]);
  });

  it("sorts groups and entries by name, case and accent insensitive, then by exact text and key, whatever the input order", () => {
    const rows = [
      row("k3", "ban", "Bàn"),
      row("k2", "Bàn", "Bàn"),
      row("k1", "Cây", "Bàn"),
      row("k0", "Ánh", "Bàn"),
      row("k4", "x", "ban"),
    ];
    const names = (r: MapItemDto[]) =>
      catalogPalette(r).map((g) => [g.group, g.entries.map((e) => e.sprite)]);
    expect(names(rows)).toEqual([
      ["Bàn", ["k0", "k2", "k3", "k1"]],
      ["ban", ["k4"]],
    ]);
    expect(names([...rows].reverse())).toEqual(names(rows));
  });

  it("groups by the exact group string; an empty list gives []", () => {
    expect(catalogPalette([])).toEqual([]);
    const g = catalogPalette([
      row("a", "A", "Decor"),
      row("b", "B", "Decor "),
      row("c", "C", "Decor"),
    ]);
    expect(g.map((x) => [x.group, x.entries.length])).toEqual([
      ["Decor", 2],
      ["Decor ", 1],
    ]);
  });

  it("an entry carries name, kind and directional from the DTO", () => {
    const [g] = catalogPalette([row("plant.large", "Cây", "Decor", { directional: true })]);
    expect(g.entries[0]).toEqual({
      sprite: "plant.large",
      name: "Cây",
      kind: "fixture",
      group: "Decor",
      directional: true,
    });
  });
});

const set = (id: string, name: string, over: Partial<SeatSetDto> = {}): SeatSetDto => ({
  id,
  name,
  mode: "desk_chair",
  deskKey: "desk.single",
  chairKey: "chair.office",
  hidden: false,
  isDefault: false,
  ...over,
});

describe("seatSetPalette", () => {
  it("visible sets only, default first then by name, one entry per id, bad shape dropped, empty is null", () => {
    expect(seatSetPalette([], "Seats")).toBeNull();
    expect(seatSetPalette([set("h", "Hid", { hidden: true })], "Seats")).toBeNull();
    const g = seatSetPalette(
      [
        set("c", "Ghế", { mode: "chair", deskKey: null }),
        set("a", "Bàn đứng", { mode: "desk", chairKey: null }),
        set("d", "Standard", { isDefault: true }),
        set("a", "Bàn đứng", { mode: "desk", chairKey: null }),
        set("x", "Bad", { mode: "chair", deskKey: "desk.single" }),
        set("h", "Hid", { hidden: true }),
      ],
      "Seats",
    )!;
    expect(g.group).toBe("Seats");
    expect(g.entries.map((e) => e.name)).toEqual(["Standard", "Bàn đứng", "Ghế"]);
    expect(g.entries.map((e) => e.sprite)).toEqual(["desk.single", "desk.single", "chair.office"]);
    expect(g.entries.map((e) => e.set?.setId)).toEqual(["d", "a", "c"]);
    expect(g.entries.every((e) => e.kind === "seat")).toBe(true);
  });

  it("paletteEntryKey and toolPaletteKey", () => {
    const [e] = seatSetPalette([set("a", "A")], "Seats")!.entries;
    expect(paletteEntryKey(e)).toBe("seat:a");
    expect(paletteEntryKey({ ...e, set: undefined, sprite: "plant.large" })).toBe("plant.large");
    expect(toolPaletteKey({ kind: "desk", set: e.set })).toBe("seat:a");
    expect(toolPaletteKey({ kind: "desk" })).toBeNull();
    expect(toolPaletteKey({ kind: "fixture", sprite: "plant.large" })).toBe("plant.large");
    expect(toolPaletteKey({ kind: "tray", seatId: "t" })).toBeNull();
    expect(toolPaletteKey(null)).toBeNull();
  });
});

describe("switchOptions (SIM-112)", () => {
  const mk = (
    id: string,
    mode: "desk_chair" | "desk" | "chair",
    over: Partial<SeatSetDto> = {},
  ): SeatSetDto => ({
    id,
    name: id,
    mode,
    deskKey: mode === "chair" ? null : "desk.single",
    chairKey: mode === "desk" ? null : "chair.office",
    hidden: false,
    isDefault: false,
    ...over,
  });
  const sets = [
    mk("b-desk", "desk", { name: "Bàn đứng" }),
    mk("a-chair", "chair", { name: "Ghế" }),
    mk("std", "desk_chair", { name: "Standard", isDefault: true }),
    mk("hid", "desk", { name: "Hidden", hidden: true }),
    mk("bad", "chair", { name: "Bad", deskKey: "desk.single" }),
  ];

  it("visible sets except the seat's own, palette order; hidden and invalid sets left out; a seat of a hidden set still gets the visible targets", () => {
    // no set = the default set: it is the seat's own
    expect(switchOptions(sets, {}).map((o) => o.id)).toEqual(["b-desk", "a-chair"]);
    const own = toShapeRef(sets[0]!)!;
    expect(switchOptions(sets, { set: own }).map((o) => o.id)).toEqual(["std", "a-chair"]);
    const hiddenOwn = toShapeRef(sets[3]!)!;
    expect(switchOptions(sets, { set: hiddenOwn }).map((o) => o.id)).toEqual([
      "std",
      "b-desk",
      "a-chair",
    ]);
    expect(switchOptions([], {})).toEqual([]);
  });
});

describe("seat set swatches (SIM-111.3)", () => {
  const set = (id: string, mode: SeatSetDto["mode"], hidden = false): SeatSetDto => {
    const art = emptySetArt();
    art.desk.s = { hasImage: true, imageVersion: 2 };
    art.chair.s = { hasImage: true, imageVersion: 3 };
    return {
      id,
      name: id,
      mode,
      deskKey: mode === "chair" ? null : "desk.single",
      chairKey: mode === "desk" ? null : "chair.office",
      hidden,
      isDefault: false,
      art,
    };
  };

  it("seatSetSwatch: the set image when it fits at s; null when wrong size, not ready, or the role is unused", () => {
    const s = set("a", "desk");
    const ref = toShapeRef(s)!;
    const ok = () => ({ w: 64, h: 32 });
    expect(seatSetSwatch(ref, s.art, "desk", ok)).toEqual({ id: "set:a|desk|s", version: 2 });
    expect(seatSetSwatch(ref, s.art, "desk", () => ({ w: 32, h: 32 }))).toBeNull();
    expect(seatSetSwatch(ref, s.art, "desk", () => null)).toBeNull();
    expect(seatSetSwatch(ref, s.art, "chair", () => ({ w: 32, h: 32 }))).toBeNull();
    expect(seatSetSwatch(ref, undefined, "desk", ok)).toBeNull();
  });

  it("seatSetSwatchEntries lists only used roles of visible sets with an image", () => {
    const ids = seatSetSwatchEntries([
      set("a", "desk"),
      set("b", "desk_chair"),
      set("c", "chair", true),
      { ...set("d", "desk"), art: undefined },
    ]).map((e) => e.id);
    expect(ids).toEqual(["set:a|desk|s", "set:b|desk|s", "set:b|chair|s"]);
  });
});

describe("kiosk in the palette (SIM-218)", () => {
  it("the games group lists kiosk.lottery", () => {
    const entry = paletteEntries().find(
      (e) => e.kind === "fixture" && e.sprite === "kiosk.lottery",
    );
    expect(entry?.group).toBe("games");
  });
});

describe("pet arena in the palette (SIM-260)", () => {
  it("the games group lists arena.pet", () => {
    const entry = paletteEntries().find((e) => e.kind === "fixture" && e.sprite === "arena.pet");
    expect(entry?.group).toBe("games");
  });
});

describe("xì dách table in the palette (SIM-280)", () => {
  it("the games group lists table.xidach", () => {
    const entry = paletteEntries().find((e) => e.kind === "fixture" && e.sprite === "table.xidach");
    expect(entry?.group).toBe("games");
  });
});

describe("tug-of-war machine in the palette (SIM-290)", () => {
  it("the games group lists machine.tug", () => {
    const entry = paletteEntries().find((e) => e.kind === "fixture" && e.sprite === "machine.tug");
    expect(entry?.group).toBe("games");
  });
});

describe("jukebox in the palette (SIM-156)", () => {
  it("the music group lists jukebox", () => {
    const entry = paletteEntries().find((e) => e.kind === "fixture" && e.sprite === "jukebox");
    expect(entry?.group).toBe("music");
  });
});

describe("SIM-178 decor in the palette", () => {
  it("paletteEntries lists the five keys in groups counter, picture, plant, rug", () => {
    const want: Record<string, string> = {
      "counter.coffee": "counter",
      "picture.wall": "picture",
      "plant.cactus": "plant",
      "plant.tall": "plant",
      rug: "rug",
    };
    for (const [sprite, group] of Object.entries(want)) {
      const entry = paletteEntries().find((e) => e.kind === "fixture" && e.sprite === sprite);
      expect(entry?.group, sprite).toBe(group);
    }
  });
});

describe("SIM-250 xmas decor in the palette", () => {
  it("paletteEntries lists the four keys in group decor", () => {
    for (const k of ["santa", "snowman", "snowqueen", "tree"]) {
      const sprite = `decor.xmas.${k}`;
      const entry = paletteEntries().find((e) => e.kind === "fixture" && e.sprite === sprite);
      expect(entry?.group, sprite).toBe("decor");
    }
  });
});

describe("SIM-255 tet decor in the palette", () => {
  it("paletteEntries lists the six keys in group decor", () => {
    for (const k of ["dao", "goat", "mai", "mam", "phao", "quat"]) {
      const sprite = `decor.tet.${k}`;
      const entry = paletteEntries().find((e) => e.kind === "fixture" && e.sprite === sprite);
      expect(entry?.group, sprite).toBe("decor");
    }
  });
});

describe("SIM-255.1 tet decor in the palette", () => {
  it("three keys in group decor", () => {
    for (const k of ["banhchung", "caudoi", "lantern"]) {
      const sprite = `decor.tet.${k}`;
      const entry = paletteEntries().find((e) => e.kind === "fixture" && e.sprite === sprite);
      expect(entry?.group, sprite).toBe("decor");
    }
  });
});

describe("SIM-297 Tết corner in the palette", () => {
  it("paletteEntries lists scene.tet in group decor", () => {
    const entry = paletteEntries().find((e) => e.kind === "fixture" && e.sprite === "scene.tet");
    expect(entry?.group).toBe("decor");
  });
});

describe("SIM-300 Tết bamboo bench in the palette", () => {
  it("paletteEntries lists scene.tet.bench in group decor", () => {
    const entry = paletteEntries().find(
      (e) => e.kind === "fixture" && e.sprite === "scene.tet.bench",
    );
    expect(entry?.group).toBe("decor");
  });
});

describe("editorPaletteGroups", () => {
  const seatGroup = { group: "Seats", entries: [] };
  const catalog = [{ group: "Plants", entries: [] }];
  it("PG1: a lobby drops the seat group and keeps the fixtures", () => {
    expect(editorPaletteGroups({ seatGroup, catalog, lobby: true })).toEqual(catalog);
  });
  it("PG2: not a lobby lists the seat group first", () => {
    expect(editorPaletteGroups({ seatGroup, catalog, lobby: false })).toEqual([
      seatGroup,
      ...catalog,
    ]);
    expect(editorPaletteGroups({ seatGroup: null, catalog, lobby: false })).toEqual(catalog);
  });
});
