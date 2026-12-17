import { describe, expect, it } from "vitest";
import { uploadedItemKey } from "@/lib/sprites/wardrobe";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";
import type { Atlas } from "./loadAtlas";
import { wornLayers } from "./worn-sheets";

const ID = "00000000-0000-4000-8000-00000000000a";
const base: Atlas = {
  manifest: { tile: 32, layers: [], frames: {} } as unknown as Atlas["manifest"],
  image: {} as HTMLImageElement,
};
const image = {} as CanvasImageSource;
const present = new Set(wardrobeTemplate("top").cells.map((c) => c.suffix));
const ref = { id: ID, version: 2, slot: "top" } as const;

describe("wornLayers", () => {
  it("only a ready entry becomes a layer, under the uploaded key", () => {
    const atlas = wornLayers(base, [ref], () => ({ image, present }));
    const key = `avatar.top.${uploadedItemKey(ID, 2)}.stand.s`;
    expect(Object.keys(atlas.manifest.frames)).toContain(key);
    expect(atlas.sources?.get(key)).toBe(image);
  });

  it("merges a ready pet sheet as pet.u-<id>-<ver>.* frames mapped to its image", () => {
    const petPresent = new Set(wardrobeTemplate("pet").cells.map((c) => c.suffix));
    const atlas = wornLayers(base, [{ id: ID, version: 2, slot: "pet" }], () => ({
      image,
      present: petPresent,
    }));
    const key = `pet.${uploadedItemKey(ID, 2)}.sit.s`;
    expect(atlas.manifest.frames[key]).toMatchObject({ w: 16, h: 16, anchor: [8, 16] });
    expect(atlas.sources?.get(key)).toBe(image);
  });

  it("loading, failed and unknown entries add none and return the same atlas", () => {
    for (const v of ["loading", "failed", null] as const) {
      expect(wornLayers(base, [ref], () => v)).toBe(base);
    }
    expect(wornLayers(base, [], () => null)).toBe(base);
  });
});
