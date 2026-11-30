import { describe, expect, it } from "vitest";
import type { PaletteEntry } from "./palette";
import { filterPalette, paletteSearchKey, type PaletteGroup } from "./palette-filter";

const e = (name: string, sprite = `s.${name}`): PaletteEntry => ({
  sprite,
  name,
  kind: "fixture",
  group: "g",
  directional: false,
});
const groups = (): PaletteGroup[] => [
  { group: "Seats", entries: [e("Bàn làm việc"), e("Desk")] },
  { group: "Đồ điện", entries: [e("Đèn"), e("Plant")] },
  { group: "Doors", entries: [e("Door")] },
];
const names = (gs: PaletteGroup[]) => gs.map((g) => [g.group, g.entries.map((x) => x.name)]);

describe("filterPalette", () => {
  it("empty and whitespace-only query returns all groups, same order", () => {
    const g = groups();
    expect(filterPalette(g, "")).toBe(g);
    expect(filterPalette(g, "   ")).toBe(g);
  });

  it("matches name ignoring case", () => {
    expect(names(filterPalette(groups(), "DESK"))).toEqual([["Seats", ["Desk"]]]);
  });

  it("matches diacritics both ways", () => {
    expect(names(filterPalette(groups(), "ban"))).toEqual([["Seats", ["Bàn làm việc"]]]);
    expect(names(filterPalette(groups(), "Bàn"))).toEqual([["Seats", ["Bàn làm việc"]]]);
    expect(names(filterPalette(groups(), "đèn"))).toEqual([["Đồ điện", ["Đèn"]]]);
    expect(names(filterPalette(groups(), "den"))).toEqual([["Đồ điện", ["Đèn"]]]);
  });

  it("group name match keeps all entries of the group", () => {
    expect(names(filterPalette(groups(), "do dien"))).toEqual([["Đồ điện", ["Đèn", "Plant"]]]);
    expect(names(filterPalette(groups(), "plant"))).toEqual([["Đồ điện", ["Plant"]]]);
  });

  it("drops groups with no match and keeps group and entry order", () => {
    expect(names(filterPalette(groups(), "d"))).toEqual([
      ["Seats", ["Desk"]],
      ["Đồ điện", ["Đèn", "Plant"]],
      ["Doors", ["Door"]],
    ]);
    expect(names(filterPalette(groups(), "oo"))).toEqual([["Doors", ["Door"]]]);
  });

  it("no match returns []", () => {
    expect(filterPalette(groups(), "zzz")).toEqual([]);
  });

  it("trims, does not mutate, and matches name not sprite key", () => {
    const g = groups();
    const copy = structuredClone(g);
    expect(names(filterPalette(g, "  desk "))).toEqual([["Seats", ["Desk"]]]);
    expect(g).toEqual(copy);
    expect(filterPalette([{ group: "G", entries: [e("Lamp", "fixture.zzz")] }], "zzz")).toEqual([]);
  });

  it("clearing the query restores all", () => {
    const g = groups();
    expect(filterPalette(filterPalette(g, "desk"), "")).toHaveLength(1);
    expect(filterPalette(g, "")).toHaveLength(3);
  });
});

describe("paletteSearchKey", () => {
  it("Escape clears a non-empty query, everything else is ignored", () => {
    expect(paletteSearchKey("Escape", "abc")).toBe("clear");
    expect(paletteSearchKey("Escape", "")).toBe("ignore");
    expect(paletteSearchKey("a", "abc")).toBe("ignore");
  });
});
