import { describe, expect, it } from "vitest";
import { create } from "./raster.mjs";
import { GLYPHS, drawText, textWidth } from "./font.mjs";
import { templateKinds } from "./template.mjs";

describe("font", () => {
  it('every char of a-z0-9.- has a 3x5 glyph; textWidth("walk.s.1") = 31; drawText throws on "A" or "_"', () => {
    for (const ch of "abcdefghijklmnopqrstuvwxyz0123456789.-") {
      expect(GLYPHS[ch], ch).toHaveLength(5);
      for (const row of GLYPHS[ch]) expect(row).toMatch(/^[#.]{3}$/);
    }
    expect(textWidth("walk.s.1")).toBe(31);
    const img = create(40, 8);
    expect(() => drawText(img, 0, 0, "A", "#000000")).toThrow();
    expect(() => drawText(img, 0, 0, "_", "#000000")).toThrow();
    drawText(img, 1, 1, "a", "#000000");
    expect([...img.data.subarray((1 * 40 + 1) * 4, (1 * 40 + 1) * 4 + 4)]).toEqual([0, 0, 0, 255]);
  });

  it("every template label fits in 32 px (textWidth <= 32)", () => {
    for (const k of templateKinds()) {
      for (const c of k.cells)
        expect(textWidth(c.label), `${k.kind} ${c.label}`).toBeLessThanOrEqual(32);
    }
  });
});
