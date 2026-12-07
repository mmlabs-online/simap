import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { MapView } from "@/lib/sprites/map-view";
import { registrySpecs, type ItemSpec, type ItemSpecLookup } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "@/lib/sprites/layout";
import { currentFloor, draftFromLayout, rotateItems, setFloor } from "./draft";
import { initEditor, savePayload } from "./editor-state";
import { startHistory } from "./history";
import { placementPreview, tryPlace, type Tool } from "./place-tool";
import { dragPreview, marqueeKeys } from "./pointer-gesture";
import { draftWarnings } from "./reachability";
import { footprintBox, itemAt } from "./tiles";
import type { Draft, OpResult } from "./types";

/**
 * SIM-140.2: the editor places, rotates, moves and saves an item whose spec has no library entry
 * (`libraryKey: null`). Nothing in production produces such a spec until SIM-140.3, so the lookup is injected.
 */
const spec = (over: Partial<ItemSpec>): ItemSpec => ({
  w: 1,
  h: 1,
  kind: "fixture",
  group: "custom",
  directional: false,
  rotations: [0],
  blocks: true,
  layer: "furniture",
  libraryKey: null,
  ...over,
});
const TABLE: Record<string, ItemSpec> = {
  "custom.1": spec({ w: 3, h: 2 }),
  "custom.2": spec({ w: 2, h: 1, directional: true, rotations: [0, 90, 180, 270] }),
  "custom.4": spec({ kind: "floor", blocks: false, layer: "floor" }),
};
const lookupOf = (table: Record<string, ItemSpec>): ItemSpecLookup => {
  return (k) => table[k] ?? registrySpecs(k);
};
const specs = lookupOf(TABLE);

const W = 10;
const H = 8;
const room = (p: Partial<RoomLayout> = {}): RoomLayout => ({
  w: W,
  h: H,
  floors: [],
  seats: [],
  fixtures: [],
  ...p,
});
const empty = (p: Partial<RoomLayout> = {}): Draft => draftFromLayout(room(p), []);
const fixtureTool = (sprite: string): Tool => ({ kind: "fixture", sprite });
const ok = (r: OpResult): Draft => {
  if (!r.ok) throw new Error(`refused: ${r.code}`);
  return r.draft;
};
const place = (d: Draft, sprite: string, x: number, y: number) => {
  const r = tryPlace(d, fixtureTool(sprite), x, y, specs);
  if (!r.ok) throw new Error(`refused: ${r.code}`);
  return r;
};
const code = (r: OpResult) => (r.ok ? "ok" : r.code);

describe("the editor places and rotates a catalog item without a library entry", () => {
  it("E1 places a non-directional item and refuses to rotate it", () => {
    const placed = place(empty(), "custom.1", 3, 3);
    expect(placed.draft.items[0]).toMatchObject({ sprite: "custom.1", rotation: 0 });
    expect(code(rotateItems(placed.draft, [placed.key], specs))).toBe("layout_bad_rotation");
  });

  it("E2 a directional item cycles 0, 90, 180, 270 and its footprint follows", () => {
    let { draft, key } = place(empty(), "custom.2", 3, 3);
    const seen: string[] = [];
    for (const want of [90, 180, 270, 0]) {
      draft = ok(rotateItems(draft, [key], specs));
      const item = draft.items[0];
      const box = footprintBox(item, specs);
      seen.push(`${item.rotation}:${box.w}x${box.h}`);
      expect(item.rotation).toBe(want);
    }
    expect(seen).toEqual(["90:1x2", "180:2x1", "270:1x2", "0:2x1"]);
    draft = ok(rotateItems(draft, [key], specs));
    expect(itemAt(draft, 3, 4, specs)?.key).toBe(key);
    expect(itemAt(draft, 4, 3, specs)).toBeNull();
  });

  it("E3 the placement ghost is the item's size, ok inside the room and not at the edge", () => {
    const tool = fixtureTool("custom.1");
    expect(placementPreview(empty(), tool, { x: 2, y: 2 }, specs)).toEqual({
      x: 2,
      y: 2,
      w: 3,
      h: 2,
      ok: true,
    });
    expect(placementPreview(empty(), tool, { x: W - 1, y: 0 }, specs)).toMatchObject({
      w: 3,
      h: 2,
      ok: false,
    });
  });

  it("E4 bounds and overlap use the spec size", () => {
    const d = empty({
      fixtures: [{ id: "c", sprite: "cabinet.filing", x: 5, y: 3, rotation: 0 }],
    });
    expect(tryPlace(d, fixtureTool("custom.1"), 3, 3, specs)).toEqual({
      ok: false,
      code: "layout_overlap",
    });
    expect(tryPlace(d, fixtureTool("custom.1"), 2, 3, specs).ok).toBe(true);
    expect(tryPlace(d, fixtureTool("custom.1"), W - 2, 0, specs)).toEqual({
      ok: false,
      code: "layout_out_of_bounds",
    });
  });

  it("E5 setFloor accepts a custom floor", () => {
    const d = ok(setFloor(empty(), "custom.4", specs));
    expect(currentFloor(d)).toEqual({ kind: "single", sprite: "custom.4" });
  });

  it("E6 a floor-kind spec is refused as a fixture", () => {
    expect(tryPlace(empty(), fixtureTool("custom.4"), 1, 1, specs)).toEqual({
      ok: false,
      code: "layout_unknown_sprite",
    });
  });

  it("E7 drag and marquee use the spec footprint", () => {
    const { draft, key } = place(empty(), "custom.1", 2, 2);
    const drag = {
      kind: "drag" as const,
      id: 1,
      cell0: { x: 2, y: 2 },
      cell: { x: 3, y: 3 },
      keys: [key],
    };
    expect(dragPreview(draft, drag, specs)).toEqual({
      ok: true,
      boxes: [{ x: 3, y: 3, w: 3, h: 2 }],
    });
    // Only the far cell (4, 3) of the 3x2 item is inside the rectangle.
    const marquee = {
      kind: "marquee" as const,
      id: 1,
      cell0: { x: 4, y: 3 },
      cell: { x: 4, y: 3 },
      additive: false,
    };
    expect(marqueeKeys(draft, marquee, specs)).toEqual([key]);
  });

  it("E8 the save pre-check accepts the placed item", () => {
    const view = {
      version: 1,
      layout: room(),
      unplaced: [],
      seatShapes: {},
      items: [],
      seatDevices: {},
    };
    const state = initEditor(view as unknown as MapView);
    const { draft } = place(empty(), "custom.1", 3, 3);
    const withItem = { ...state, specs, history: startHistory(draft) };
    expect(savePayload(withItem).ok).toBe(true);
    expect(savePayload({ ...withItem, specs: registrySpecs })).toMatchObject({
      ok: false,
      reason: "invalid",
      code: "layout_unknown_sprite",
    });
  });

  it("E9 draftWarnings treats a blocking custom item as blocking", () => {
    // The chair tile (4, 2) is walled in by two plants and the custom item below it.
    const draft = draftFromLayout(
      {
        w: 7,
        h: 5,
        floors: [],
        seats: [{ id: "s", code: "R-1", sprite: "desk.single", x: 4, y: 1, rotation: 0 }],
        fixtures: [
          { id: "door", sprite: "door", x: 0, y: 0, rotation: 0 },
          { id: "a", sprite: "plant.large", x: 3, y: 2, rotation: 0 },
          { id: "b", sprite: "plant.large", x: 5, y: 2, rotation: 0 },
          { id: "c", sprite: "custom.w", x: 3, y: 3, rotation: 0 },
        ],
      },
      [],
    );
    const lookup = (blocks: boolean) => lookupOf({ "custom.w": spec({ w: 3, h: 1, blocks }) });
    expect(draftWarnings(draft, lookup(true)).unreachable).toEqual([{ key: "s:s", code: "R-1" }]);
    expect(draftWarnings(draft, lookup(false))).toEqual({ noDoor: false, unreachable: [] });
  });

  it("E10 the editor modules no longer read registry behaviour", () => {
    const forbidden = [
      "spriteInfo",
      "FIXTURE_GROUPS",
      "rotationAllowed",
      "nextRotation(",
      "footprintAt(",
      "FootprintLookup",
      "registryFootprints",
      "catalogFootprints",
      "specsWithSizes",
      "REGISTRY",
      "@/lib/sprites/registry",
    ];
    for (const file of [
      "draft",
      "place-tool",
      "tiles",
      "pointer-gesture",
      "editor-state",
      "save-run",
      "reachability",
    ]) {
      const lines = readFileSync(new URL(`./${file}.ts`, import.meta.url), "utf8").split("\n");
      const code = lines.filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l));
      for (const token of forbidden) {
        expect(
          code.filter((l) => l.includes(token)),
          `${file}.ts mentions ${token}`,
        ).toEqual([]);
      }
    }
  });

  // Intended edge change (plan Assumption A5): a draft fixture whose key the lookup has no spec for can no longer be
  // told apart from a non-directional one, so a rotate refuses with `layout_bad_rotation` (was
  // `layout_unknown_sprite`). No real registry key lacks a spec today, so the lookup is cut off here; stored layouts
  // never reach this because `resolveLayout` drops such keys.
  it("intended edge change: a fixture without a spec refuses a rotate as layout_bad_rotation", () => {
    const d = draftFromLayout(
      room({ fixtures: [{ id: "c", sprite: "cabinet.filing", x: 2, y: 2, rotation: 0 }] }),
      [],
    );
    expect(code(rotateItems(d, ["f:0"], () => null))).toBe("layout_bad_rotation");
    expect(code(rotateItems(d, ["f:0"]))).toBe("ok");
  });
});
