import { describe, expect, it } from "vitest";
import { rampFor } from "@/lib/sprites/palette";
import { SEED_COLOURS } from "./seed";
import { colourTones } from "./tones";

const hex = (c: number[]) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

describe("colourTones", () => {
  it("#ffffff is the index greys; #000000 is all #000000", () => {
    expect(colourTones("#ffffff")).toEqual({ light: "#e6e6e6", mid: "#bdbdbd", dark: "#8f8f8f" });
    expect(colourTones("#000000")).toEqual({ light: "#000000", mid: "#000000", dark: "#000000" });
  });

  it("equals rampFor as hex for every seed colour and a few free colours", () => {
    for (const h of [...SEED_COLOURS.map((c) => c.hex), "#123456", "#fe00a1", "#7f7f7f"]) {
      const r = rampFor(h)!;
      expect(colourTones(h)).toEqual({ light: hex(r[0]), mid: hex(r[1]), dark: hex(r[2]) });
    }
  });

  it("pads channels, is lowercase, and refuses invalid input", () => {
    expect(colourTones("#101010")!.dark).toBe("#090909");
    expect(colourTones("#ABCDEF")).toEqual(colourTones("#abcdef"));
    for (const bad of ["#fff", "ffffff", "#gggggg", "#ffffffff", ""]) {
      expect(colourTones(bad)).toBeNull();
    }
  });
});
