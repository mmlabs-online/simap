import { describe, expect, it } from "vitest";
import { SEASONS } from "@/lib/season";
import { effectCopy } from "./theme";

describe("theme effect copy", () => {
  it("effect copy exists for every effect each season defines; labels and hints non-empty", () => {
    for (const s of SEASONS)
      for (const k of s.effects) {
        const c = effectCopy(s.key, k);
        expect(c.label.trim()).not.toBe("");
        expect(c.hint.trim()).not.toBe("");
      }
  });
  it("Christmas effect copy is unchanged", () => {
    expect(effectCopy("christmas", "snowfall")).toEqual({
      label: "Snowfall",
      hint: "Pixel snowflakes fall over every page. Hidden for members who prefer reduced motion.",
    });
    expect(effectCopy("christmas", "season-cursor")).toEqual({
      label: "Season cursor",
      hint: "Replaces the mouse arrow with a seasonal one. Touch screens are not affected.",
    });
  });
});
