import { describe, expect, it } from "vitest";
import { HAIR_RAMP, SHIRT_RAMP, SKIN_RAMP } from "./avatar";
import { INDEX_COLOURS, parseHex, rampFor, remapRgba } from "./palette";

describe("rampFor", () => {
  it("rampFor(#ffffff) is the index colours; #000000 is black; invalid hex is null", () => {
    expect(rampFor("#ffffff")).toEqual(INDEX_COLOURS);
    expect(rampFor("#000000")).toEqual([
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]);
    for (const bad of ["", "#fff", "ffffff", "#gggggg", "#ffffffff", "red"]) {
      expect(rampFor(bad), bad).toBeNull();
    }
    expect(parseHex("#FF8000")).toEqual([255, 128, 0]);
  });

  it("rampFor equals the old multiply on the placeholder greys", () => {
    for (const hex of [...SKIN_RAMP, ...HAIR_RAMP, ...SHIRT_RAMP]) {
      const c = parseHex(hex)!;
      const ramp = rampFor(hex)!;
      [0xe6, 0xbd, 0x8f].forEach((g, i) => {
        expect(ramp[i], `${hex} ${g}`).toEqual(c.map((v) => Math.round((v * g) / 255)));
      });
    }
  });
});

describe("remapRgba", () => {
  it("remaps exact index RGB only, keeps alpha, leaves outline/other colours and transparent pixels", () => {
    const ramp = rampFor("#ff0000")!;
    const data = new Uint8ClampedArray([
      0xe6,
      0xe6,
      0xe6,
      255, // light
      0xbd,
      0xbd,
      0xbd,
      128, // mid, half alpha
      0x8f,
      0x8f,
      0x8f,
      255, // dark
      0x2a,
      0x31,
      0x40,
      255, // outline
      0xe7,
      0xe6,
      0xe6,
      255, // near miss
      0xe6,
      0xe6,
      0xe6,
      0, // transparent
    ]);
    expect(remapRgba(data, INDEX_COLOURS, ramp)).toBe(3);
    expect(Array.from(data)).toEqual([
      ...ramp[0],
      255,
      ...ramp[1],
      128,
      ...ramp[2],
      255,
      0x2a,
      0x31,
      0x40,
      255,
      0xe7,
      0xe6,
      0xe6,
      255,
      0xe6,
      0xe6,
      0xe6,
      0,
    ]);
  });
});
