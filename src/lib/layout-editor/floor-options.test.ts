import { describe, expect, it } from "vitest";
import type { MapItemDto } from "@/lib/map-items/types";
import { floorOptions } from "./floor-options";

const art = { sprite: null, hasImage: false, imageVersion: 0 };
const row = (builtinKey: string, name: string, over: Partial<MapItemDto> = {}): MapItemDto => ({
  builtinKey,
  name,
  group: "floor",
  w: 1,
  h: 1,
  hidden: false,
  kind: "floor",
  directional: false,
  fixedSize: true,
  art: { n: art, e: art, s: art, w: art },
  ...over,
});

const keys = (l: { builtinKey: string }[]) => l.map((i) => i.builtinKey);

describe("floorOptions", () => {
  const catalog = [
    row("floor.wood", "Sàn gỗ"),
    row("floor.carpet", "Carpet", { hidden: true }),
    row("floor.lavender", "Lavender"),
    row("desk.single", "Desk", { kind: "seat", group: "desk" }),
  ];

  it("keeps only floor kind items that are not hidden", () => {
    expect(keys(floorOptions(catalog, [], null))).toEqual(["floor.wood", "floor.lavender"]);
  });

  it("keeps a hidden current floor with its name", () => {
    const out = floorOptions(catalog, [], "floor.carpet");
    expect(keys(out)).toEqual(["floor.wood", "floor.lavender", "floor.carpet"]);
  });

  it("keeps a current floor missing from the catalog through the layout rows, which win", () => {
    const { hidden: _h, ...layoutRow } = row("floor.carpet.alt", "Alt carpet");
    const out = floorOptions(catalog, [layoutRow], "floor.carpet.alt");
    expect(out.at(-1)?.name).toBe("Alt carpet");
    expect(keys(floorOptions(catalog, [], "floor.carpet.alt"))).not.toContain("floor.carpet.alt");
  });

  it("never adds a non-floor current sprite", () => {
    expect(keys(floorOptions(catalog, [], "desk.single"))).not.toContain("desk.single");
  });

  it("lists all 22 non-hidden catalog floors in catalog order", () => {
    const floors = Array.from({ length: 22 }, (_, n) =>
      row(`floor.f${String(n).padStart(2, "0")}`, `Floor ${n}`),
    );
    expect(
      keys(floorOptions([...floors, row("desk.single", "Desk", { kind: "seat" })], [], null)),
    ).toEqual(floors.map((f) => f.builtinKey));
  });
});
