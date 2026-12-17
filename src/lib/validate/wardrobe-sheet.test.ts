import { describe, expect, it } from "vitest";
import { INDEX_COLOURS } from "@/lib/sprites/palette";
import type { UploadSlot } from "@/lib/sprites/wardrobe";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";
import { validateWardrobeSheet } from "@/lib/validate/wardrobe-sheet";

const OTHER = [10, 20, 30];

function sheet(slot: UploadSlot, rgb: readonly number[] = OTHER) {
  const t = wardrobeTemplate(slot);
  const data = new Uint8Array(t.width * t.height * 4);
  const put = (x: number, y: number, c: readonly number[], a = 255) => {
    const i = (y * t.width + x) * 4;
    data.set([c[0], c[1], c[2], a], i);
  };
  const fill = (label: string) => {
    const [x, y] = t.cells.find((c) => c.label === label)!.rect;
    for (let dy = 4; dy < 10; dy++) for (let dx = 4; dx < 10; dx++) put(x + dx, y + dy, rgb);
  };
  for (const c of t.cells) if (c.required) fill(c.label);
  return { t, data, put, fill, width: t.width, height: t.height };
}
const run = (slot: UploadSlot, s: ReturnType<typeof sheet>, recolourable = false) =>
  validateWardrobeSheet({ slot, recolourable, width: s.width, height: s.height, data: s.data });

describe("validateWardrobeSheet", () => {
  it("missing_frame lists all empty required cells in template order", () => {
    const s = sheet("top");
    const [a, b] = ["walk.e.2", "sit.n"].map((l) => s.t.cells.find((c) => c.label === l)!.rect);
    for (const [x, y] of [a, b])
      for (let dy = 0; dy < 32; dy++)
        for (let dx = 0; dx < 32; dx++)
          s.data.fill(0, ((y + dy) * s.width + x + dx) * 4, ((y + dy) * s.width + x + dx) * 4 + 4);
    expect(run("top", s)).toEqual({
      ok: false,
      code: "missing_frame",
      cells: ["walk.e.2", "sit.n"],
    });
  });

  it("ok for a complete top sheet with index colours", () => {
    const s = sheet("top", INDEX_COLOURS[1]);
    expect(run("top", s, true)).toEqual({ ok: true });
  });

  it("wrong_size for a width or height that differs from the template", () => {
    const s = sheet("top");
    expect(
      validateWardrobeSheet({
        slot: "top",
        recolourable: false,
        width: s.width + 1,
        height: s.height,
        data: new Uint8Array(0),
      }),
    ).toEqual({ ok: false, code: "wrong_size" });
    expect(
      validateWardrobeSheet({
        slot: "top",
        recolourable: false,
        width: s.width,
        height: s.height + 1,
        data: s.data,
      }),
    ).toEqual({ ok: false, code: "wrong_size" });
  });

  it("data length not width*height*4 -> wrong_size", () => {
    const s = sheet("face");
    expect(
      validateWardrobeSheet({
        slot: "face",
        recolourable: false,
        width: s.width,
        height: s.height,
        data: s.data.subarray(4),
      }),
    ).toEqual({ ok: false, code: "wrong_size" });
  });

  it("empty optional cell (w, trim) is not missing", () => {
    const s = sheet("outfit");
    expect(s.t.cells.some((c) => !c.required && c.label.includes("w"))).toBe(true);
    expect(run("outfit", s)).toEqual({ ok: true });
  });

  it("headwear and face need only s, e, n (3 cells); w absent is ok", () => {
    for (const slot of ["headwear", "face"] as const) {
      const s = sheet(slot);
      expect(s.t.cells.filter((c) => c.required).map((c) => c.label)).toEqual(["s", "e", "n"]);
      expect(run(slot, s)).toEqual({ ok: true });
    }
  });

  it("content in the gutter or guide area is ignored", () => {
    const s = sheet("face");
    for (let x = 0; x < 3; x++) s.put(x, 0, OTHER);
    expect(run("face", s)).toEqual({ ok: true });
    const e = sheet("face");
    e.data.fill(0);
    for (let x = 0; x < 3; x++) e.put(x, 0, OTHER);
    expect(run("face", e)).toEqual({ ok: false, code: "missing_frame", cells: ["s", "e", "n"] });
  });

  it("a cell with alpha 0 everywhere but RGB non-zero counts as empty", () => {
    const s = sheet("face");
    s.data.fill(0);
    for (const c of s.t.cells) {
      const [x, y] = c.rect;
      s.put(x + 5, y + 5, OTHER, 0);
    }
    expect(run("face", s)).toMatchObject({ code: "missing_frame" });
  });

  it("background_not_transparent when a required cell has no transparent pixel", () => {
    const s = sheet("headwear");
    const [x, y] = s.t.cells[1].rect;
    for (let dy = 0; dy < 32; dy++) for (let dx = 0; dx < 32; dx++) s.put(x + dx, y + dy, OTHER);
    expect(run("headwear", s)).toEqual({
      ok: false,
      code: "background_not_transparent",
      cells: ["e"],
    });
  });

  it("no_index_colours for a recolourable top with none of the three index colours", () => {
    expect(run("top", sheet("top"), true)).toEqual({ ok: false, code: "no_index_colours" });
  });

  it("no_index_colours when the only index-colour pixel is outside every cell rect", () => {
    const s = sheet("top");
    s.put(0, 0, INDEX_COLOURS[0]);
    expect(run("top", s, true)).toEqual({ ok: false, code: "no_index_colours" });
  });

  it("index colours are not required for non-recolourable items, nor for headwear/face", () => {
    expect(run("top", sheet("top"), false)).toEqual({ ok: true });
    expect(run("headwear", sheet("headwear"), true)).toEqual({ ok: true });
    expect(run("face", sheet("face"), true)).toEqual({ ok: true });
  });

  it("accepts Uint8Array and Uint8ClampedArray", () => {
    const s = sheet("face");
    const args = { slot: "face" as const, recolourable: false, width: s.width, height: s.height };
    expect(validateWardrobeSheet({ ...args, data: s.data })).toEqual({ ok: true });
    expect(validateWardrobeSheet({ ...args, data: new Uint8ClampedArray(s.data) })).toEqual({
      ok: true,
    });
  });

  describe("pet", () => {
    it("a valid sheet passes, also when recolourable is set", () => {
      expect(run("pet", sheet("pet"))).toEqual({ ok: true });
      expect(run("pet", sheet("pet"), true)).toEqual({ ok: true });
    });

    it("wrong_size for a top-sized sheet", () => {
      const t = wardrobeTemplate("top");
      expect(
        validateWardrobeSheet({
          slot: "pet",
          recolourable: false,
          width: t.width,
          height: t.height,
          data: new Uint8Array(t.width * t.height * 4),
        }),
      ).toEqual({ ok: false, code: "wrong_size" });
    });

    it("missing_frame names sleep", () => {
      const s = sheet("pet");
      const [x, y] = s.t.cells.find((c) => c.label === "sleep")!.rect;
      for (let dy = 0; dy < 16; dy++)
        for (let dx = 0; dx < 16; dx++)
          s.data.fill(0, ((y + dy) * s.width + x + dx) * 4, ((y + dy) * s.width + x + dx) * 4 + 4);
      expect(run("pet", s)).toEqual({ ok: false, code: "missing_frame", cells: ["sleep"] });
    });

    it("background_not_transparent names walk.e.1", () => {
      const s = sheet("pet");
      const [x, y] = s.t.cells.find((c) => c.label === "walk.e.1")!.rect;
      for (let dy = 0; dy < 16; dy++) for (let dx = 0; dx < 16; dx++) s.put(x + dx, y + dy, OTHER);
      expect(run("pet", s)).toEqual({
        ok: false,
        code: "background_not_transparent",
        cells: ["walk.e.1"],
      });
    });

    it("index_colours_not_allowed names the cells with an index-colour pixel", () => {
      const s = sheet("pet");
      for (const l of ["sit.s", "walk.s.0"]) {
        const [x, y] = s.t.cells.find((c) => c.label === l)!.rect;
        s.put(x + 1, y + 1, INDEX_COLOURS[0]);
      }
      expect(run("pet", s)).toEqual({
        ok: false,
        code: "index_colours_not_allowed",
        cells: ["walk.s.0", "sit.s"],
      });
    });

    it("an index colour at alpha < 255 is allowed", () => {
      const s = sheet("pet");
      const [x, y] = s.t.cells.find((c) => c.label === "sleep")!.rect;
      s.put(x + 1, y + 1, INDEX_COLOURS[0], 128);
      expect(run("pet", s)).toEqual({ ok: true });
    });
  });
});
