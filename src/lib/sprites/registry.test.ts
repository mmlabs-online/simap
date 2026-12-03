import { describe, expect, it } from "vitest";
import { paletteEntries } from "@/lib/layout-editor/palette";
import { spriteAllowedFor } from "@/lib/map-items/art";
import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import { spriteInfo } from "@/lib/validate/layout";
import { DEVICE_SPRITE_FAMILIES } from "./device-sprites";
import { FRAME_KEYS, isPlaceableKey, REGISTRY } from "./registry";

const variants = FRAME_KEYS.filter((k) => REGISTRY[k].variantOf);

describe("variant keys are not placeable (GAME-009)", () => {
  it("there are variant keys, and isPlaceableKey excludes exactly them", () => {
    expect(variants.length).toBeGreaterThan(0);
    for (const k of FRAME_KEYS) expect(isPlaceableKey(k), k).toBe(!variants.includes(k));
    expect(isPlaceableKey("nope")).toBe(false);
  });

  it("no variant key in paletteEntries, LIBRARY_ITEMS, DEVICE_SPRITE_FAMILIES, spriteInfo, spriteAllowedFor", () => {
    const palette = new Set(paletteEntries().map((e) => e.sprite));
    const library = new Set(LIBRARY_ITEMS.map((i) => i.builtinKey));
    for (const k of variants) {
      expect(palette.has(k), `palette ${k}`).toBe(false);
      expect(library.has(k), `library ${k}`).toBe(false);
      expect(DEVICE_SPRITE_FAMILIES, k).not.toContain(k);
      expect(spriteAllowedFor({ kind: "fixture" }, k), `art ${k}`).toBe(false);
    }
  });

  it("a stored layout may not use a variant key (spriteInfo has none)", () => {
    expect(spriteInfo("prop.mug")).not.toBeNull();
    for (const k of variants) expect(spriteInfo(k), k).toBeNull();
  });
});
