import { describe, expect, it } from "vitest";
import { templateKind } from "../../../scripts/sprites/template.mjs";
import { itemKeys } from "@/lib/sprites/wardrobe";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";

describe("wardrobeTemplate", () => {
  it.each(["top", "outfit", "headwear", "face", "pet"] as const)(
    "layout equals templateKind() for %s",
    (slot) => {
      const k = templateKind(slot)!;
      const t = wardrobeTemplate(slot);
      expect(t.cells.map((c) => c.rect)).toEqual(k.cells.map((c) => c.rect));
      expect(t.cells.map((c) => c.suffix)).toEqual(k.cells.map((c) => c.suffix));
      expect(t.cells.map((c) => c.required)).toEqual(k.cells.map((c) => c.required));
      const last = k.cells[k.cells.length - 1].rect;
      expect(t.width).toBeGreaterThanOrEqual(last[0] + last[2]);
    },
  );

  it("required cell counts: 21 for top and outfit, 3 for headwear and face", () => {
    const n = (s: "top" | "outfit" | "headwear" | "face") =>
      wardrobeTemplate(s).cells.filter((c) => c.required).length;
    expect([n("top"), n("outfit"), n("headwear"), n("face")]).toEqual([21, 21, 3, 3]);
  });

  it("pet: 128 x 128, 16 cells of 16 x 16, all required, walk s/e/n 0..3 then sit s/e/n, sleep", () => {
    const t = wardrobeTemplate("pet");
    expect([t.width, t.height, t.cells.length]).toEqual([128, 128, 16]);
    expect(t.cells.every((c) => c.required && c.rect[2] === 16 && c.rect[3] === 16)).toBe(true);
    expect(t.cells.map((c) => c.suffix)).toEqual([
      ...["s", "e", "n"].flatMap((d) => [0, 1, 2, 3].map((n) => `walk.${d}.${n}`)),
      "sit.s",
      "sit.e",
      "sit.n",
      "sleep",
    ]);
  });

  it("the pet template size differs from every other slot", () => {
    const sizes = ["top", "outfit", "headwear", "face", "pet"].map((s) => {
      const t = wardrobeTemplate(s as "pet");
      return `${t.width}x${t.height}`;
    });
    // top and outfit share a size, as do headwear and face; the pet size is its own.
    expect(new Set(sizes)).toEqual(new Set(["160x336", "160x48", "128x128"]));
  });

  it("pet cell suffixes equal itemKeys(pet) suffixes", () => {
    const keys = itemKeys({ id: "x", slot: "pet" }).map((k) => k.replace(/^pet\.x\./, ""));
    expect(
      wardrobeTemplate("pet")
        .cells.map((c) => c.suffix)
        .sort(),
    ).toEqual([...keys].sort());
  });
});
