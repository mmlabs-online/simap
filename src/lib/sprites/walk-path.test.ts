import { describe, expect, it } from "vitest";
import { catalogSpecs, registrySpecs } from "./item-spec";
import type { Placement, RoomLayout, Rotation } from "./layout";
import {
  findPath,
  pathFromDoor,
  pathTo,
  walkGrid,
  walkTarget,
  type Tile,
  type WalkGrid,
} from "./walk-path";
import type { SeatShape } from "@/lib/seat-sets/shape";

const room = (over: Partial<RoomLayout> = {}): RoomLayout => ({
  w: 7,
  h: 5,
  floors: [],
  seats: [],
  fixtures: [],
  ...over,
});
const desk = (id: string, x: number, y: number, rotation: Rotation = 0) => ({
  id,
  code: id,
  sprite: "desk.single",
  x,
  y,
  rotation,
});
const fx = (
  id: string,
  sprite: string,
  x: number,
  y: number,
  rotation: Rotation = 0,
): Placement => ({ id, sprite, x, y, rotation });
const grid = (layout: RoomLayout) => walkGrid(layout, registrySpecs);
const isBlocked = (g: WalkGrid, t: Tile) => g.blocked[t.y * g.w + t.x] === 1;
const adjacent = (a: Tile, b: Tile) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
const door = fx("door", "door", 0, 0);
const plant = (id: string, x: number, y: number) => fx(id, "plant.large", x, y);

function pathOf(layout: RoomLayout, seat = "s") {
  const g = grid(layout);
  const r = pathFromDoor(g, seat);
  if (!r.ok) throw new Error(r.reason);
  return { g, path: r.path };
}

describe("walkGrid and pathFromDoor", () => {
  it("finds a path from the door entry tile to the chair", () => {
    const { g, path } = pathOf(room({ seats: [desk("s", 4, 1)], fixtures: [door] }));
    expect(g.chairs.s).toMatchObject({ x: 4, y: 2, key: "chair.office.n" });
    expect(g.entries).toEqual([
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 2 },
    ]);
    expect(g.entries).toContainEqual(path[0]);
    expect(path.at(-1)).toEqual({ x: 4, y: 2 });
    for (let i = 1; i < path.length; i++) expect(adjacent(path[i - 1], path[i])).toBe(true);
  });

  it("avoids blocking tiles: the path goes around a wall of plants", () => {
    const plants = [0, 1, 2, 3].map((y) => plant(`p${y}`, 2, y));
    const { g, path } = pathOf(room({ seats: [desk("s", 4, 1)], fixtures: [door, ...plants] }));
    expect(path.some((t) => t.y === 4)).toBe(true);
    for (const t of path.slice(0, -1)) expect(isBlocked(g, t)).toBe(false);
  });

  it("door tiles are never on the path; the path starts on a free tile next to the door", () => {
    const { g, path } = pathOf(room({ seats: [desk("s", 4, 1)], fixtures: [door] }));
    expect(isBlocked(g, { x: 0, y: 0 })).toBe(true);
    expect(isBlocked(g, { x: 0, y: 1 })).toBe(true);
    expect(path.some((t) => t.x === 0 && t.y < 2)).toBe(false);
    const doorTiles = [
      { x: 0, y: 0 },
      { x: 0, y: 1 },
    ];
    expect(doorTiles.some((d) => adjacent(d, path[0]))).toBe(true);
  });

  it("without a door, or with a door whose neighbours are all blocked, there is no door", () => {
    expect(pathFromDoor(grid(room({ seats: [desk("s", 4, 1)] })), "s")).toEqual({
      ok: false,
      reason: "no_door",
    });
    const plug = [plant("a", 1, 0), plant("b", 1, 1), plant("c", 0, 2)];
    const g = grid(room({ seats: [desk("s", 4, 1)], fixtures: [door, ...plug] }));
    expect(g.entries).toEqual([]);
    expect(pathFromDoor(g, "s")).toEqual({ ok: false, reason: "no_door" });
  });

  it("a seat without a chair in the room has no chair", () => {
    const g = grid(room({ seats: [desk("s", 4, 1)], fixtures: [door] }));
    expect(pathFromDoor(g, "missing")).toEqual({ ok: false, reason: "no_chair" });
  });

  it("a chair walled in by blocking items is unreachable", () => {
    const walls = [plant("a", 3, 2), plant("b", 5, 2), plant("c", 4, 3)];
    const g = grid(room({ seats: [desk("s", 4, 1)], fixtures: [door, ...walls] }));
    expect(pathFromDoor(g, "s")).toEqual({ ok: false, reason: "unreachable" });
  });

  it("with two doors only one reaches the chair: the path starts there", () => {
    // Door B (6,3)-(6,4) is sealed in by plants; its entry tiles are not connected to the chair.
    const seal = [plant("a", 4, 3), plant("b", 4, 4), plant("c", 5, 2), plant("d", 6, 1)];
    const doorB = fx("doorB", "door", 6, 3);
    const { path, g } = pathOf(
      room({ seats: [desk("s", 4, 1)], fixtures: [door, doorB, ...seal] }),
    );
    expect(g.entries.some((t) => t.x >= 5)).toBe(true);
    expect(path[0].x).toBeLessThanOrEqual(1);
  });

  it("with two doors that both reach the chair the nearer one wins", () => {
    const doorB = fx("doorB", "door", 6, 0);
    const near = pathOf(room({ seats: [desk("s", 1, 1)], fixtures: [door, doorB] }));
    expect(near.path[0].x).toBeLessThanOrEqual(1);
    const far = pathOf(room({ seats: [desk("s", 4, 1)], fixtures: [door, doorB] }));
    expect(far.path[0].x).toBeGreaterThanOrEqual(5);
  });

  it("is deterministic: the same input gives the same path, neighbours go north, west, east, south", () => {
    const layout = room({ seats: [desk("s", 4, 1)], fixtures: [door] });
    expect(pathOf(layout).path).toEqual(pathOf(layout).path);
    const open = { w: 3, h: 3, blocked: new Uint8Array(9) };
    expect(findPath(open, [{ x: 0, y: 0 }], { x: 2, y: 2 })).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
    ]);
  });

  it("a chair enclosed on three sides is reached through the open side", () => {
    const walls = [plant("a", 3, 2), plant("b", 5, 2)];
    const { path } = pathOf(room({ seats: [desk("s", 4, 1)], fixtures: [door, ...walls] }));
    expect(path.at(-2)).toEqual({ x: 4, y: 3 });
    expect(path.at(-1)).toEqual({ x: 4, y: 2 });
  });

  it("non-blocking items do not block; tiles outside the room are not walkable", () => {
    const g = grid(room({ fixtures: [fx("k", "prop.keyboard", 3, 3), plant("p", 2, 3)] }));
    expect(isBlocked(g, { x: 3, y: 3 })).toBe(false);
    expect(isBlocked(g, { x: 2, y: 3 })).toBe(true);
    expect(findPath(g, [{ x: -1, y: 0 }], { x: 1, y: 1 })).toBeNull();
    expect(findPath(g, [{ x: 0, y: 0 }], { x: 7, y: 0 })).toBeNull();
  });

  it("the catalog footprint wins and rotation 90 swaps width and height", () => {
    const lookup = catalogSpecs(
      [
        { builtinKey: "plant.large", w: 2, h: 2 },
        { builtinKey: "desk.single", w: 3, h: 1 },
      ],
      registrySpecs,
    );
    const g = walkGrid(
      room({ seats: [desk("s", 1, 1, 90)], fixtures: [plant("p", 4, 3)] }),
      lookup,
    );
    for (const [x, y] of [
      [4, 3],
      [5, 3],
      [4, 4],
      [5, 4],
    ]) {
      expect(isBlocked(g, { x, y })).toBe(true);
    }
    for (const y of [1, 2, 3]) expect(isBlocked(g, { x: 1, y })).toBe(true);
    expect(isBlocked(g, { x: 2, y: 1 })).toBe(false);
    expect(g.chairs.s).toMatchObject({ x: 2, y: 2, key: "chair.office.w" });
  });

  it("a door is found by its base sprite at every rotation, with or without a catalog row", () => {
    const rows = catalogSpecs([{ builtinKey: "door", w: 1, h: 2 }], registrySpecs);
    for (const rotation of [0, 90, 180, 270] as const) {
      const layout = room({ fixtures: [fx("d", "door", 3, 2, rotation)] });
      expect(grid(layout).entries.length).toBeGreaterThan(0);
      expect(walkGrid(layout, rows).entries.length).toBeGreaterThan(0);
    }
  });

  it("chair to chair: a path between two chairs, null when the goal is walled in", () => {
    const seats = [desk("a", 1, 1), desk("b", 5, 1)];
    const g = grid(room({ seats }));
    const path = findPath(g, [g.chairs.a], g.chairs.b);
    expect(path?.[0]).toEqual({ x: 1, y: 2 });
    expect(path?.at(-1)).toEqual({ x: 5, y: 2 });
    const walled = grid(
      room({ seats, fixtures: [plant("a", 4, 2), plant("b", 6, 2), plant("c", 5, 3)] }),
    );
    expect(findPath(walled, [walled.chairs.a], walled.chairs.b)).toBeNull();
  });
});

describe("walkGrid per seat shape", () => {
  const DESK: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
  const CHAIR: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
  const chairSeat = (id: string, x: number, y: number, rotation: Rotation = 180) => ({
    ...desk(id, x, y, rotation),
    sprite: "chair.office",
  });

  it("Standard spots equal the chair tiles", () => {
    const g = grid(room({ seats: [desk("s", 3, 2), desk("t", 1, 3, 180)] }));
    for (const id of ["s", "t"])
      expect(g.spots[id]).toMatchObject({ x: g.chairs[id].x, y: g.chairs[id].y });
    expect(g.spots.s.dir).toBe("n");
    expect(g.spots.s.pose).toBe("sit");
  });

  it("desk-only: the spot is the goal and there is no chairs entry", () => {
    const g = walkGrid(room({ seats: [desk("s", 3, 2)], fixtures: [door] }), registrySpecs, {
      s: DESK,
    });
    expect(g.chairs.s).toBeUndefined();
    expect(g.spots.s).toMatchObject({ x: 3, y: 3, pose: "stand" });
    expect(isBlocked(g, { x: 3, y: 2 })).toBe(true);
    expect(pathFromDoor(g, "s").ok).toBe(true);
  });

  it("chair-only: the anchor is the goal and is not blocked; pathFromDoor reaches it", () => {
    const g = walkGrid(
      room({ seats: [chairSeat("c", 3, 2, 90)], fixtures: [door] }),
      registrySpecs,
      {
        c: CHAIR,
      },
    );
    expect(g.spots.c).toEqual({ x: 3, y: 2, dir: "e", pose: "sit" });
    expect(g.chairs.c).toMatchObject({ x: 3, y: 2, key: "chair.office.e" });
    expect(isBlocked(g, { x: 3, y: 2 })).toBe(false);
    const r = pathFromDoor(g, "c");
    expect(r.ok && r.path.at(-1)).toEqual({ x: 3, y: 2 });
  });
});

describe("walk targets and sit spots (GAME-025)", () => {
  const sofa = (x: number, y: number) => fx("sofa", "sofa", x, y);
  const withSofa = () =>
    grid(room({ seats: [desk("s", 4, 2)], fixtures: [door, sofa(1, 3), plant("p", 6, 0)] }));
  const at = (g: WalkGrid, x: number, y: number) => g.free[y * g.w + x] === 1;

  it("walkGrid: free excludes blocked, seat desk, chair tile, desk-only standing spot", () => {
    const g = withSofa();
    expect(at(g, 6, 0)).toBe(false); // plant
    expect(at(g, 0, 0)).toBe(false); // door
    expect(at(g, 4, 2)).toBe(false); // seat desk
    expect(at(g, g.spots.s.x, g.spots.s.y)).toBe(false); // chair tile
    expect(at(g, 1, 3)).toBe(false); // sit tile
    expect(at(g, 3, 4)).toBe(true);
    expect(Object.keys(g.sitSpots).sort()).toEqual(["1,3", "2,3"]);
  });

  it("SIM-252: a sofa at rotation 90 blocks both tiles and gives sit spots facing e on both; walkTarget to one ends in a sit pose facing e; rotation 270 faces w", () => {
    const g = grid(room({ seats: [desk("s", 4, 2)], fixtures: [door, fx("v", "sofa", 1, 3, 90)] }));
    expect(at(g, 1, 3)).toBe(false);
    expect(at(g, 1, 4)).toBe(false);
    expect(Object.keys(g.sitSpots).sort()).toEqual(["1,3", "1,4"]);
    for (const y of [3, 4]) {
      expect(walkTarget(g, { x: 1, y })).toEqual({ ok: true, kind: "sit", dir: "e", pose: "sit" });
    }
    const w = grid(
      room({ seats: [desk("s", 4, 2)], fixtures: [door, fx("v", "sofa", 1, 3, 270)] }),
    );
    expect(walkTarget(w, { x: 1, y: 3 })).toEqual({ ok: true, kind: "sit", dir: "w", pose: "sit" });
  });

  it("walkTarget: kinds of destination", () => {
    const g = withSofa();
    const spot = g.spots.s;
    expect(walkTarget(g, { x: 3, y: 4 })).toEqual({ ok: true, kind: "free" });
    expect(walkTarget(g, { x: 6, y: 0 })).toEqual({ ok: false, reason: "blocked" });
    expect(walkTarget(g, { x: -1, y: 0 })).toEqual({ ok: false, reason: "out_of_bounds" });
    expect(walkTarget(g, spot, { ownSeatId: "s" })).toMatchObject({ ok: true, kind: "own_seat" });
    expect(walkTarget(g, spot, { ownSeatId: "other" })).toEqual({ ok: false, reason: "seat" });
    expect(walkTarget(g, { x: 1, y: 3 })).toEqual({ ok: true, kind: "sit", dir: "s", pose: "sit" });
    expect(walkTarget(g, { x: 1, y: 3 }, { takenSitSpots: new Set(["1,3"]) })).toEqual({
      ok: false,
      reason: "taken",
    });
  });

  it("pathTo ends on a sit spot with its facing; own seat gives its spot dir", () => {
    const g = withSofa();
    const r = pathTo(g, [{ x: 3, y: 0 }], { x: 2, y: 3 });
    expect(r.path?.at(-1)).toEqual({ x: 2, y: 3 });
    expect(r.path && "target" in r && r.target).toMatchObject({ kind: "sit", dir: "s" });
    const own = pathTo(g, [{ x: 3, y: 0 }], g.spots.s, { ownSeatId: "s" });
    expect("target" in own && own.target.dir).toBe(g.spots.s.dir);
  });

  it("pathTo never crosses a blocked tile, a sit tile or another seat spot", () => {
    const g = withSofa();
    const r = pathTo(g, [{ x: 3, y: 0 }], { x: 2, y: 3 });
    for (const t of r.path!.slice(0, -1))
      expect(at(g, t.x, t.y) || (t.x === 3 && t.y === 0)).toBe(true);
    // Walled in by sit tiles and plants: unreachable.
    const walled = grid(
      room({
        fixtures: [
          plant("a", 4, 1),
          plant("b", 6, 1),
          plant("c", 4, 3),
          plant("d", 6, 3),
          plant("e", 5, 1),
          plant("f", 5, 3),
          plant("g", 4, 2),
          plant("h", 6, 2),
        ],
      }),
    );
    expect(pathTo(walled, [{ x: 0, y: 4 }], { x: 5, y: 2 })).toEqual({
      path: null,
      reason: "unreachable",
    });
  });

  it("pathTo from a start on a blocked or seat tile still works", () => {
    const g = withSofa();
    const spot = g.spots.s;
    expect(pathTo(g, [spot], { x: 3, y: 4 }).path?.[0]).toEqual({ x: spot.x, y: spot.y });
    expect(pathTo(g, [{ x: 1, y: 3 }], { x: 3, y: 4 }).path).not.toBeNull();
  });
});

describe("chair.public (GAME-026)", () => {
  const withChair = (rotation: Rotation) =>
    grid(
      room({
        seats: [desk("s", 4, 2)],
        fixtures: [door, fx("cp", "chair.public", 2, 3, rotation), plant("p", 6, 0)],
      }),
    );

  it("its tile blocks pass-through, is not free, and is a sit target facing its rotation", () => {
    for (const [r, dir] of [
      [0, "s"],
      [90, "e"],
      [180, "n"],
      [270, "w"],
    ] as const) {
      const g = withChair(r);
      expect(isBlocked(g, { x: 2, y: 3 })).toBe(true);
      expect(g.free[3 * g.w + 2]).toBe(0);
      expect(Object.keys(g.sitSpots)).toEqual(["2,3"]);
      expect(walkTarget(g, { x: 2, y: 3 })).toEqual({ ok: true, kind: "sit", dir, pose: "sit" });
    }
  });

  it("pathTo ends on it and no path crosses it", () => {
    const g = withChair(0);
    const r = pathTo(g, [{ x: 3, y: 0 }], { x: 2, y: 3 });
    expect(r.path?.at(-1)).toEqual({ x: 2, y: 3 });
    const other = pathTo(g, [{ x: 1, y: 3 }], { x: 3, y: 3 });
    expect(other.path).not.toBeNull();
    expect(other.path!.some((t) => t.x === 2 && t.y === 3)).toBe(false);
  });
});

describe("jukebox (SIM-156)", () => {
  it("a jukebox blocks its tiles and adds no sit spot", () => {
    const g = grid(room({ fixtures: [fx("j", "jukebox", 3, 2)] }));
    expect(isBlocked(g, { x: 3, y: 2 })).toBe(true);
    expect(Object.keys(g.sitSpots)).toEqual([]);
  });
});

describe("pet arena (SIM-260)", () => {
  it("an arena blocks its 3 x 2 tiles and adds no sit spot", () => {
    const g = grid(room({ fixtures: [fx("a", "arena.pet", 3, 2)] }));
    for (const x of [3, 4, 5]) {
      for (const y of [2, 3]) expect(isBlocked(g, { x, y }), `${x},${y}`).toBe(true);
    }
    expect(isBlocked(g, { x: 6, y: 2 })).toBe(false);
    expect(Object.keys(g.sitSpots)).toEqual([]);
  });
});

describe("xì dách table (SIM-280)", () => {
  it("a xì dách table blocks its 3 x 2 tiles and adds no sit spot", () => {
    const g = grid(room({ fixtures: [fx("a", "table.xidach", 3, 2)] }));
    for (const x of [3, 4, 5]) {
      for (const y of [2, 3]) expect(isBlocked(g, { x, y }), `${x},${y}`).toBe(true);
    }
    expect(isBlocked(g, { x: 6, y: 2 })).toBe(false);
    expect(Object.keys(g.sitSpots)).toEqual([]);
  });
});

describe("large xì dách set (SIM-302)", () => {
  const free = (g: WalkGrid, x: number, y: number) => g.free[y * g.w + x] === 1;
  const blockedIn = (g: WalkGrid) => g.blocked.reduce((n, b) => n + b, 0);

  it("blocks the top and the chairs (22 tiles) and leaves the other 13 free", () => {
    const g = grid(room({ w: 9, h: 7, fixtures: [fx("a", "table.xidach.large", 1, 1)] }));
    expect(blockedIn(g)).toBe(22);
    for (const [x, y] of [
      [1, 1],
      [3, 1],
      [1, 2],
      [1, 5],
      [4, 5],
      [7, 5],
    ]) {
      expect(free(g, x!, y!), `${x},${y}`).toBe(true);
    }
    for (const [x, y] of [
      [4, 1],
      [2, 1],
      [2, 2],
      [6, 4],
      [1, 3],
      [3, 5],
    ]) {
      expect(isBlocked(g, { x: x!, y: y! }), `${x},${y}`).toBe(true);
    }
    // SIM-303: the seven chairs are sit spots and stay blocking.
    const spots = ["4,1", "2,1", "6,1", "1,3", "7,3", "3,5", "5,5"];
    expect(Object.keys(g.sitSpots).sort()).toEqual([...spots].sort());
    for (const k of spots) {
      const [x, y] = k.split(",").map(Number);
      expect(isBlocked(g, { x: x!, y: y! }), k).toBe(true);
      expect(walkTarget(g, { x: x!, y: y! })).toMatchObject({ ok: true, kind: "sit" });
    }
  });

  it("an old table still blocks its 6 tiles", () => {
    expect(blockedIn(grid(room({ fixtures: [fx("a", "table.xidach", 3, 2)] })))).toBe(6);
  });

  it("a set partly outside the room blocks only the tiles inside it", () => {
    // Columns 0 to 3 and rows 0 to 2 of the set are inside: 6 top tiles, the banker, seat 1 and seat 3.
    const g = grid(room({ w: 4, h: 3, fixtures: [fx("a", "table.xidach.large", 0, 0)] }));
    expect(blockedIn(g)).toBe(9);
    // Only the chairs inside: the banker, seat 1 and seat 3.
    expect(Object.keys(g.sitSpots).sort()).toEqual(["0,2", "1,0", "3,0"]);
  });
});

describe("tug-of-war machine (SIM-290)", () => {
  it("a tug-of-war machine blocks its 2 x 1 tiles and adds no sit spot", () => {
    const g = grid(room({ fixtures: [fx("a", "machine.tug", 3, 2)] }));
    for (const x of [3, 4]) expect(isBlocked(g, { x, y: 2 }), `${x},2`).toBe(true);
    expect(isBlocked(g, { x: 5, y: 2 })).toBe(false);
    expect(isBlocked(g, { x: 3, y: 3 })).toBe(false);
    expect(Object.keys(g.sitSpots)).toEqual([]);
  });
});

describe("SIM-178 rug", () => {
  it("a rug never blocks the walk grid (path crosses both rug tiles)", () => {
    const layout = room({
      seats: [desk("s", 4, 1)],
      fixtures: [
        door,
        fx("r", "rug", 1, 2),
        plant("a", 1, 1),
        plant("b", 1, 3),
        plant("c", 2, 1),
        plant("d", 2, 3),
      ],
    });
    const g = grid(layout);
    expect(isBlocked(g, { x: 1, y: 2 })).toBe(false);
    expect(isBlocked(g, { x: 2, y: 2 })).toBe(false);
    const { path } = pathOf(layout);
    expect(path).toContainEqual({ x: 1, y: 2 });
    expect(path).toContainEqual({ x: 2, y: 2 });
  });
});

describe("Tết bamboo bench walk grid (SIM-300)", () => {
  const bench = fx("b", "scene.tet.bench", 2, 1);
  const spots = [2, 3, 4].map((x) => ({ x, y: 2 }));
  const benchRoom = (fixtures: Placement[] = []) =>
    grid(room({ fixtures: [door, bench, ...fixtures] }));

  it("blocks the back row and makes the three front tiles sit spots facing s", () => {
    const g = benchRoom();
    for (const x of [2, 3, 4]) {
      expect(isBlocked(g, { x, y: 1 })).toBe(true);
      expect(walkTarget(g, { x, y: 1 })).toEqual({ ok: false, reason: "blocked" });
    }
    expect(Object.keys(g.sitSpots).sort()).toEqual(["2,2", "3,2", "4,2"]);
    for (const s of spots)
      expect(walkTarget(g, s)).toEqual({ ok: true, kind: "sit", dir: "s", pose: "sit" });
  });

  it("each spot is reachable with a free row in front", () => {
    const g = benchRoom();
    for (const s of spots) expect(pathTo(g, [{ x: 6, y: 4 }], s).path?.at(-1)).toEqual(s);
  });

  it("the middle spot cannot be reached when the tile in front of it is blocked", () => {
    const g = benchRoom([plant("p", 3, 3)]);
    expect(pathTo(g, [{ x: 6, y: 4 }], spots[1]!).path).toBeFalsy();
    for (const s of [spots[0]!, spots[2]!])
      expect(pathTo(g, [{ x: 6, y: 4 }], s).path?.at(-1)).toEqual(s);
  });
});

describe("scene standing spots (SIM-298)", () => {
  const g = grid(room({ w: 10, h: 8, fixtures: [fx("t", "scene.tet", 3, 3)] }));

  it("gives the standing pose per spot; the back row is blocked", () => {
    for (const x of [3, 4, 5])
      expect(walkTarget(g, { x, y: 4 })).toEqual({
        ok: true,
        kind: "sit",
        dir: "s",
        pose: "stand",
      });
    expect(walkTarget(g, { x: 4, y: 3 })).toEqual({ ok: false, reason: "blocked" });
  });

  it("the middle spot is reached from the front only", () => {
    const r = pathTo(g, [{ x: 0, y: 4 }], { x: 4, y: 4 });
    expect(r.path?.at(-2)).toEqual({ x: 4, y: 5 });
  });
});
