import { describe, expect, it } from "vitest";
import * as rules from "../src/lib/xidach/rules";
import { createCountingPlayer, simulate } from "./xidach-sim.mjs";

describe("repeatable", () => {
  const options = { rounds: 400, seed: 7 };

  it("gives equal results for a seed and other results for another", () => {
    const first = simulate(rules, options);
    expect(simulate(rules, options)).toEqual(first);
    expect(simulate(rules, { ...options, seed: 8 }).rows).not.toEqual(first.rows);
  });

  it("has a cell per player and banker strategy, within -2..2", () => {
    const { rows } = simulate(rules, options);
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      expect(row.cells).toHaveLength(5);
      for (const cell of row.cells) expect(Math.abs(cell.mean)).toBeLessThanOrEqual(2);
    }
  });
});

describe("counting player", () => {
  it("never stands when it may not and never draws when it may not", () => {
    const draws = createCountingPlayer(rules);
    for (const at of [16, 19]) {
      expect(draws(["2S", "3H"], at)).toBe(true);
      expect(draws(["10S", "5H"], at)).toBe(true);
      expect(draws(["AS", "KH"], at)).toBe(false);
      expect(draws(["10S", "8H", "7D"], at)).toBe(false);
      expect(draws(["2S", "2H", "2D", "2C", "3S"], at)).toBe(false);
    }
  });
});
