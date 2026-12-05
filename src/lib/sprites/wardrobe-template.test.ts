import { describe, expect, it } from "vitest";
import { templateKinds } from "../../../scripts/sprites/template.mjs";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";

describe("wardrobeTemplate", () => {
  it.each(["top", "outfit", "headwear", "face"] as const)(
    "layout equals templateKinds() for %s",
    (slot) => {
      const k = templateKinds().find((t) => t.kind === slot)!;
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
});
