import { describe, expect, it } from "vitest";
import { decideSceneSpot, HOLD_LIMIT_MS } from "./scene-hold";

const places = [3, 4, 5].map((x) => ({ x, y: 4 }));
const NOW = 10_000_000;
const held = (memberId: string, x: number, ms: number) => ({
  memberId,
  x,
  y: 4,
  sit: true,
  heldSince: NOW - ms,
});
const decide = (entries: ReturnType<typeof held>[], x = 4, memberId = "me", stale: string[] = []) =>
  decideSceneSpot(entries, { x, y: 4, memberId }, places, NOW, (e) => stale.includes(e.memberId));
const full = (a: number, b: number, c: number) => [
  held("a", 3, a),
  held("b", 4, b),
  held("c", 5, c),
];
const at = (x: number, ...clear: string[]) => ({ ok: true, x, y: 4, clear });

describe("decideSceneSpot", () => {
  it("the asked place if free, else the leftmost free one; nobody is cleared while one is free", () => {
    expect(decide([], 5)).toEqual(at(5));
    expect(decide([held("a", 4, HOLD_LIMIT_MS * 2)])).toEqual(at(3));
  });

  it("takes over only past exactly 10 minutes", () => {
    expect(HOLD_LIMIT_MS).toBe(600_000);
    expect(decide(full(600_000, 1, 1))).toEqual({ ok: false });
    expect(decide(full(600_001, 1, 1))).toEqual(at(3, "a"));
  });

  it("the longest held first, the leftmost on a tie", () => {
    expect(decide(full(700_000, 900_000, 800_000))).toEqual(at(4, "b"));
    expect(decide(full(1, 900_000, 900_000))).toEqual(at(4, "b"));
  });

  it("a stale holder counts as free and is cleared", () => {
    expect(decide(full(1, 1, 1), 4, "me", ["c"])).toEqual(at(5, "c"));
  });

  it("a member already in the scene takes over nobody: only their own place counts as free", () => {
    expect(decide(full(900_000, 900_000, 900_000), 4, "a")).toEqual(at(3));
  });
});
