import { describe, expect, it } from "vitest";
import { fnv1a } from "@/lib/sprites/avatar";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "@/lib/sprites/layout";
import { pathTo, walkGrid } from "@/lib/sprites/walk-path";
import { spawnTile } from "./spawn";

const grid = (w: number, h: number, free: number[], entries: { x: number; y: number }[] = []) => ({
  w,
  h,
  free: Uint8Array.from(free),
  entries,
});

/** A 6 x 4 lobby with a two-tile door on the left wall; `extra` fixtures are added beside it. */
const doorRoom = (extra: RoomLayout["fixtures"] = []): RoomLayout => ({
  w: 6,
  h: 4,
  floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 6, h: 4 }],
  seats: [],
  fixtures: [{ id: "door", sprite: "door", x: 0, y: 1, rotation: 0 }, ...extra],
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

  it("a door entry closed off by furniture is never a spawn", () => {
    const g = walkGrid(
      doorRoom([{ id: "plant", sprite: "plant.large", x: 1, y: 0, rotation: 0 }]),
      registrySpecs,
    );
    expect(g.entries).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 1, y: 2 },
      { x: 0, y: 3 },
    ]);
    const connected = g.entries.slice(1);
    const floor = [...g.free.keys()]
      .filter((i) => g.free[i] === 1 && i !== 0)
      .map((i) => ({ x: i % g.w, y: Math.floor(i / g.w) }));
    for (let n = 0; n < 200; n++) {
      const spawn = spawnTile(g, `m${n}`)!;
      expect(connected).toContainEqual(spawn);
      for (const t of floor) expect(pathTo(g, [spawn], t).path).not.toBeNull();
    }
  });

  it("all entries connected: today's tiles", () => {
    const g = walkGrid(doorRoom(), registrySpecs);
    for (const id of ["m1", "member-a", "Nguyễn Thị Hằng", "Trần Đức Anh", "Lê Hoàng Minh"]) {
      expect(spawnTile(g, id)).toEqual(g.entries[fnv1a(id) % g.entries.length]);
    }
  });

  const ids = Array.from({ length: 50 }, (_, n) => `m${n}`);
  const picks = (g: ReturnType<typeof grid>) =>
    new Set(ids.map((id) => JSON.stringify(spawnTile(g, id))));
  const tiles = (...list: [number, number][]) =>
    new Set(list.map(([x, y]) => JSON.stringify({ x, y })));

  it("no door: the largest region", () => {
    expect(picks(grid(5, 1, [1, 0, 1, 1, 1]))).toEqual(tiles([2, 0], [3, 0], [4, 0]));
  });

  it("every entry outside the largest region: a tile of the largest region", () => {
    const g = grid(5, 1, [1, 0, 1, 1, 1], [{ x: 0, y: 0 }]);
    expect(picks(g)).toEqual(tiles([2, 0], [3, 0], [4, 0]));
  });

  it("equal regions: the one with a door entry, else the first in row-major order", () => {
    const left = { x: 0, y: 0 };
    const right = { x: 2, y: 0 };
    expect(picks(grid(3, 1, [1, 0, 1], [right]))).toEqual(tiles([2, 0]));
    expect(picks(grid(3, 1, [1, 0, 1]))).toEqual(tiles([0, 0]));
    expect(picks(grid(3, 1, [1, 0, 1], [left, right]))).toEqual(tiles([0, 0]));
  });

  it("diagonal contact does not connect", () => {
    expect(picks(grid(3, 2, [1, 1, 0, 0, 0, 1]))).toEqual(tiles([0, 0], [1, 0]));
  });
});
