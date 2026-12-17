import { describe, expect, it } from "vitest";
import { bumpGeneration, sheetStatus, sheetTarget } from "./item-sheet-state";
import { item } from "./test-wardrobe";

const up = (slot: "top" | "headwear", over = {}) => item(slot, 0, { builtinKey: null, ...over });

describe("item-sheet-state", () => {
  it("sheetTarget: builtin, headwear without hairMode and null give null; uploaded gives {id, version: generation, slot}", () => {
    const none = new Map<string, number>();
    expect(sheetTarget(null, none)).toBeNull();
    expect(sheetTarget(item("top", 0), none)).toBeNull();
    expect(sheetTarget(up("headwear", { hairMode: null }), none)).toBeNull();
    const row = up("top");
    expect(sheetTarget(row, none)).toEqual({ id: row.id, version: 0, slot: "top" });
    expect(sheetTarget(row, new Map([[row.id, 2]]))).toEqual({
      id: row.id,
      version: 2,
      slot: "top",
    });
  });

  it("sheetTarget for an uploaded pet gives slot pet; a pet with no sheet gives null", () => {
    const none = new Map<string, number>();
    const pet = item("pet", 0, { builtinKey: null, imageVersion: 1 });
    expect(sheetTarget(pet, new Map([[pet.id, 1]]))).toEqual({
      id: pet.id,
      version: 1,
      slot: "pet",
    });
    expect(sheetTarget(item("pet", 0, { builtinKey: null }), none)).toBeNull();
  });

  it("bumpGeneration does not mutate", () => {
    const m = new Map([["a", 1]]);
    const next = bumpGeneration(m, "a");
    expect(next.get("a")).toBe(2);
    expect(m.get("a")).toBe(1);
    expect(bumpGeneration(m, "b").get("b")).toBe(1);
  });

  it("status by store state", () => {
    expect(sheetStatus(null)).toBeNull();
    expect(sheetStatus("loading")).toBe("loading");
    expect(sheetStatus("failed")).toBe("failed");
    expect(sheetStatus({ image: {}, present: new Set() })).toBe("ready");
  });
});
