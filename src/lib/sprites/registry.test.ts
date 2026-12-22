import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { paletteEntries } from "@/lib/layout-editor/palette";
import { spriteAllowedFor } from "@/lib/map-items/art";
import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import { spriteInfo } from "@/lib/validate/layout";
import { DEVICE_SPRITE_FAMILIES } from "./device-sprites";
import { FRAME_KEYS, isPlaceableKey, REGISTRY } from "./registry";
import type { SpriteManifest } from "./types";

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

describe("pet keys are not placeable (GAME-038)", () => {
  it("pet keys are not in paletteEntries, LIBRARY_ITEMS, DEVICE_SPRITE_FAMILIES, spriteAllowedFor", () => {
    const pets = FRAME_KEYS.filter((k) => k.startsWith("pet."));
    expect(pets).toHaveLength(209);
    const palette = new Set(paletteEntries().map((e) => e.sprite));
    const library = new Set(LIBRARY_ITEMS.map((i) => i.builtinKey));
    for (const k of pets) {
      expect(palette.has(k), `palette ${k}`).toBe(false);
      expect(library.has(k), `library ${k}`).toBe(false);
      expect(DEVICE_SPRITE_FAMILIES, k).not.toContain(k);
      expect(spriteAllowedFor({ kind: "fixture" }, k), `art ${k}`).toBe(false);
    }
  });
});

describe("desk tabletops (BUG-016)", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
  ) as SpriteManifest;
  const withTop = FRAME_KEYS.filter((k) => REGISTRY[k].top !== undefined);

  it("top only on desk.* keys, and every desk.* key has one", () => {
    expect(withTop.length).toBeGreaterThan(0);
    for (const k of FRAME_KEYS) expect(withTop.includes(k), k).toBe(k.startsWith("desk."));
  });

  it("top is four positive integers inside the manifest frame rect", () => {
    for (const k of withTop) {
      const [x, y, w, h] = REGISTRY[k].top!;
      const f = manifest.frames[k];
      for (const v of [w, h]) expect(Number.isInteger(v) && v > 0, k).toBe(true);
      expect(Number.isInteger(x) && Number.isInteger(y), k).toBe(true);
      expect(x, k).toBeGreaterThanOrEqual(f.anchor[0]);
      expect(y, k).toBeGreaterThanOrEqual(f.anchor[1]);
      expect(x + w, k).toBeLessThanOrEqual(f.anchor[0] + f.w);
      expect(y + h, k).toBeLessThanOrEqual(f.anchor[1] + f.h);
    }
  });
});
