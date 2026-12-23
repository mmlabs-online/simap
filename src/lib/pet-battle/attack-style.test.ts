import { describe, expect, it } from "vitest";
import { ATTACK_STYLES, attackStyle } from "./attack-style";

const IDS = Array.from({ length: 2000 }, (_, i) => `00000000-0000-4000-8000-${i * 7919}`);
const ROUNDS = Array.from({ length: 10 }, (_, i) => i + 1);
const matches = IDS.map((id) => ROUNDS.map((no) => ATTACK_STYLES.indexOf(attackStyle(id, no))));

describe("attackStyle", () => {
  it("the same for the same match and round", () => {
    const of = (id: string) => [1, 2, 3, 4].map((no) => attackStyle(id, no));
    expect(of("b1")).toEqual(of("b1"));
    // Fixed values, so a change of the hash is noticed: a running match must not change its style.
    expect(of("b1")).toEqual(["dash", "pounce", "dash", "headbutt"]);
    expect(of("b2")).toEqual(["dash", "pounce", "headbutt", "pounce"]);
  });

  it("never twice in a row", () => {
    for (const styles of matches) {
      for (let n = 1; n < styles.length; n++) expect(styles[n]).not.toBe(styles[n - 1]);
    }
  });

  it("no style is favoured", () => {
    for (let s = 0; s < 3; s++) {
      const share = matches.flat().filter((v) => v === s).length / (IDS.length * ROUNDS.length);
      expect(share).toBeGreaterThan(0.3);
      expect(share).toBeLessThan(0.37);
    }
    for (let n = 1; n < ROUNDS.length; n++) {
      const up = matches.filter((m) => m[n] === (m[n - 1]! + 1) % 3).length / IDS.length;
      expect(up, `round ${n + 1}`).toBeGreaterThan(0.45);
      expect(up, `round ${n + 1}`).toBeLessThan(0.55);
    }
    // Nine rounds: the low bit of plain `fnv1a` alternates with a one-digit round, so two styles would take turns.
    const all = matches.filter((m) => new Set(m.slice(0, 9)).size === 3).length;
    expect(all / IDS.length).toBeGreaterThanOrEqual(0.98);
  });
});
