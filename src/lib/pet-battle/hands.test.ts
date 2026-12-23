import { describe, expect, it } from "vitest";
import { HAND_H, HAND_SHAPES, HAND_W } from "./hands";
import { PET_MOVES } from "./rules";

describe("HAND_SHAPES", () => {
  it.each(PET_MOVES)("%s fits its box and has no overlapping pixels", (move) => {
    const seen = new Set<string>();
    for (const [x, y, w, h] of HAND_SHAPES[move]) {
      expect(x + w).toBeLessThanOrEqual(HAND_W);
      expect(y + h).toBeLessThanOrEqual(HAND_H);
      for (let i = x; i < x + w; i++)
        for (let j = y; j < y + h; j++) {
          expect(seen.has(`${i}.${j}`)).toBe(false);
          seen.add(`${i}.${j}`);
        }
    }
    expect(seen.size).toBeGreaterThan(60);
  });

  it("the three hands differ", () => {
    expect(new Set(PET_MOVES.map((m) => JSON.stringify(HAND_SHAPES[m]))).size).toBe(3);
  });
});
