import { describe, expect, it } from "vitest";
import { fnv1a } from "@/lib/sprites/avatar";
import { spawnTile } from "./spawn";

const grid = (w: number, h: number, free: number[], entries: { x: number; y: number }[] = []) => ({
  w,
  h,
  free: Uint8Array.from(free),
  entries,
});

describe("spawnTile", () => {
  it("picks a door entry tile when the room has a door", () => {
    const g = grid(3, 2, [1, 1, 1, 1, 1, 1], [{ x: 1, y: 0 }]);
    expect(spawnTile(g, "m1")).toEqual({ x: 1, y: 0 });
  });

  it("same member, same tile; the pick is fnv1a(memberId) % entries", () => {
    const entries = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ];
    const g = grid(3, 1, [1, 1, 1], entries);
    expect(spawnTile(g, "member-a")).toEqual(entries[fnv1a("member-a") % 3]);
    expect(spawnTile(g, "member-a")).toEqual(spawnTile(g, "member-a"));
  });

  it("an entry tile that is not free is skipped", () => {
    const g = grid(2, 1, [0, 1], [{ x: 0, y: 0 }]);
    expect(spawnTile(g, "m1")).toEqual({ x: 1, y: 0 });
  });

  it("no door: a free walkable tile, never a blocked tile, sit spot or seat spot", () => {
    const g = grid(3, 2, [0, 0, 1, 0, 0, 0]);
    expect(spawnTile(g, "m1")).toEqual({ x: 2, y: 0 });
  });

  it("no door and no free tile: null", () => {
    expect(spawnTile(grid(2, 2, [0, 0, 0, 0]), "m1")).toBeNull();
    expect(spawnTile(grid(1, 1, [0], [{ x: 0, y: 0 }]), "m1")).toBeNull();
  });
});
