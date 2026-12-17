import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodePng } from "./png.mjs";
import { crop } from "./raster.mjs";
import { SOFA_COLOURS, SOFA_E_ROWS, SOFA_VERTICAL_KEYS } from "./sofa-vertical.mjs";

type Img = { w: number; h: number; data: Uint8Array };
const colours = (img: Img) => {
  const set = new Set<string>();
  for (let p = 0; p < img.data.length; p += 4) {
    if (!img.data[p + 3]) continue;
    set.add("#" + [0, 1, 2].map((i) => img.data[p + i]!.toString(16).padStart(2, "0")).join(""));
  }
  return set;
};

describe("vertical sofa", () => {
  it("both frames are 32 x 64 (a 1 x 2 footprint, no headroom), opaque or clear pixels only", () => {
    for (const draw of Object.values(SOFA_VERTICAL_KEYS)) {
      const img = draw() as Img;
      expect([img.w, img.h]).toEqual([32, 64]);
      for (let p = 3; p < img.data.length; p += 4) expect([0, 255]).toContain(img.data[p]);
    }
    expect(new Set(SOFA_E_ROWS.map((r) => r.length))).toEqual(new Set([16]));
  });

  it("uses exactly the colours of the committed sofa frame", () => {
    const atlas = decodePng(readFileSync("public/sprites/office.png")) as Img;
    const f = JSON.parse(readFileSync("public/sprites/office.json", "utf8")).frames.sofa;
    const sofa = colours(crop(atlas, f.x, f.y, f.w, f.h) as Img);
    expect(sofa).toEqual(new Set(Object.values(SOFA_COLOURS)));
    for (const draw of Object.values(SOFA_VERTICAL_KEYS)) {
      expect(colours(draw() as Img)).toEqual(sofa);
    }
  });

  it("sofa.w is the mirror of sofa.e and the art stands on the canvas bottom", () => {
    const e = SOFA_VERTICAL_KEYS["sofa.e"]() as Img;
    const w = SOFA_VERTICAL_KEYS["sofa.w"]() as Img;
    for (let y = 0; y < e.h; y++) {
      for (let x = 0; x < e.w; x++) {
        expect(w.data[(y * w.w + (w.w - 1 - x)) * 4 + 3]).toBe(e.data[(y * e.w + x) * 4 + 3]);
      }
    }
    const bottom = [...Array(e.w).keys()].some((x) => e.data[((e.h - 1) * e.w + x) * 4 + 3]);
    expect(bottom).toBe(true);
  });
});
