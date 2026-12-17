import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PET_SLEEP_MS,
  nextSince,
  petKey,
  petOps,
  restTiles,
  sideTiles,
  sleepDue,
  zzzOps,
  type PetRest,
  type RestAnchor,
} from "./pet";
import { TILE } from "./placement";
import type { Direction, SpriteManifest } from "./types";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const size = { w: 10, h: 10 };
const allFree = () => true;
const anchor = (
  seatId: string,
  x: number,
  y: number,
  dir: Direction = "s",
  memberId = seatId,
): RestAnchor => ({ seatId, memberId, prefix: "pet.shiba", x, y, dir });
const tileOf = (r: ReturnType<typeof restTiles>, id: string) => r[id].tile;

describe("sideTiles (OQ-253, as seen from the chair's facing)", () => {
  it("left, right, behind for s, n, e, w", () => {
    expect(sideTiles("s")).toEqual([
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: -1 },
    ]);
    expect(sideTiles("n")).toEqual([
      { dx: -1, dy: 0 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
    ]);
    expect(sideTiles("e")).toEqual([
      { dx: 0, dy: -1 },
      { dx: 0, dy: 1 },
      { dx: -1, dy: 0 },
    ]);
    expect(sideTiles("w")).toEqual([
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 },
      { dx: 1, dy: 0 },
    ]);
  });
});

describe("restTiles", () => {
  it("all free: the left tile", () => {
    const r = restTiles([anchor("a", 4, 4)], allFree, size);
    expect(r.a).toEqual({ tile: { x: 5, y: 4 }, dx: 0, overlap: false });
  });

  it("left blocked: right; left and right blocked: behind", () => {
    const a = [anchor("a", 4, 4)];
    expect(
      tileOf(
        restTiles(a, (x, y) => !(x === 5 && y === 4), size),
        "a",
      ),
    ).toEqual({ x: 3, y: 4 });
    const noSides = (x: number, y: number) => y !== 4;
    expect(tileOf(restTiles(a, noSides, size), "a")).toEqual({ x: 4, y: 3 });
  });

  it("all blocked: overlap on the anchor tile with the offset per facing", () => {
    const dx: Record<Direction, number> = { s: 8, n: -8, e: -8, w: 8 };
    for (const dir of ["s", "n", "e", "w"] as const) {
      const r = restTiles([anchor("a", 4, 4, dir)], () => false, size);
      expect(r.a).toEqual({ tile: { x: 4, y: 4 }, dx: dx[dir], overlap: true });
    }
  });

  it("two seats sharing a candidate: the lower member id wins, the other takes its next one", () => {
    // Seat a at (4,4) facing s: left (5,4). Seat b at (6,4) facing n: left (5,4) too.
    const a = anchor("a", 4, 4, "s", "m2");
    const b = anchor("b", 6, 4, "n", "m1");
    const r = restTiles([a, b], (x, y) => !(x === 4 && y === 4) && !(x === 6 && y === 4), size);
    expect(tileOf(r, "b")).toEqual({ x: 5, y: 4 });
    expect(tileOf(r, "a")).toEqual({ x: 3, y: 4 });
  });

  it("shuffled input gives the same output", () => {
    const list = [
      anchor("a", 4, 4, "s", "m3"),
      anchor("b", 6, 4, "n", "m1"),
      anchor("c", 5, 5, "e", "m2"),
      anchor("d", 5, 3, "w", "m2"),
    ];
    const free = (x: number, y: number) => !list.some((l) => l.x === x && l.y === y);
    const base = restTiles(list, free, size);
    expect(restTiles([...list].reverse(), free, size)).toEqual(base);
    expect(restTiles([list[2], list[0], list[3], list[1]], free, size)).toEqual(base);
  });

  it("skips a candidate outside the room, on a blocked tile or on another seat's spot", () => {
    const edge = restTiles([anchor("a", 9, 4, "s")], allFree, size);
    expect(tileOf(edge, "a")).toEqual({ x: 8, y: 4 });
    const other = anchor("b", 5, 4, "s");
    const r = restTiles([anchor("a", 4, 4, "s"), other], (x, y) => !(x === 5 && y === 4), size);
    expect(tileOf(r, "a")).toEqual({ x: 3, y: 4 });
    const spot = restTiles([anchor("a", 4, 4), anchor("b", 5, 4, "n", "z")], allFree, size);
    expect(tileOf(spot, "a")).toEqual({ x: 3, y: 4 });
  });

  it("a desk-only seat anchors on its standing spot like any chair", () => {
    const r = restTiles([anchor("a", 2, 7, "n")], allFree, size);
    expect(tileOf(r, "a")).toEqual({ x: 1, y: 7 });
  });

  it("an overlap does not take a tile: a later pet still gets its free tile", () => {
    const list = [anchor("a", 4, 4, "e", "m1"), anchor("b", 8, 8, "s", "m2")];
    const r = restTiles(list, (x, y) => x === 9 && y === 8, size);
    expect(r.a.overlap).toBe(true);
    expect(r.b).toEqual({ tile: { x: 9, y: 8 }, dx: 0, overlap: false });
  });
});

const rest = (over: Partial<PetRest> = {}): PetRest => ({
  ...anchor("a", 4, 4, "s"),
  tileX: 5,
  tileY: 4,
  dx: 0,
  ...over,
});

describe("petOps", () => {
  it("shadow first, then the sit frame at the tile plus the frame anchor", () => {
    const ops = petOps(manifest, rest(), false);
    expect(ops.map((o) => o.key)).toEqual(["pet.shadow", "pet.shiba.sit.s"]);
    const f = manifest.frames["pet.shiba.sit.s"];
    expect(ops[1]).toMatchObject({
      x: 5 * TILE + f.anchor[0],
      y: 4 * TILE + f.anchor[1],
      w: f.w,
      h: f.h,
      layer: "avatar",
    });
    expect(ops[1]).not.toHaveProperty("flip");
  });

  it("facing w uses sit.e mirrored", () => {
    const ops = petOps(manifest, rest({ dir: "w" }), false);
    expect(ops[1]).toMatchObject({ key: "pet.shiba.sit.e", flip: true });
  });

  it("sleep faces its owner: mirrored when the owner is west, not when east or in the same column", () => {
    expect(petOps(manifest, rest(), true)[1]).toMatchObject({ key: "pet.shiba.sleep", flip: true });
    expect(petOps(manifest, rest({ tileX: 3 }), true)[1]).not.toHaveProperty("flip");
    expect(petOps(manifest, rest({ tileX: 4, dx: 0 }), true)[1]).not.toHaveProperty("flip");
    expect(petOps(manifest, rest({ tileX: 4, dx: 8 }), true)[1]).toHaveProperty("flip", true);
  });

  it("a missing frame draws nothing", () => {
    expect(petOps(manifest, rest({ prefix: "pet.u-none-1" }), false)).toEqual([]);
    expect(petOps(manifest, rest({ prefix: "pet.u-none-1" }), true)).toEqual([]);
  });
});

describe("sleep timer (OQ-254)", () => {
  it("sleepDue at 60 s", () => {
    expect(sleepDue(1000, 1000 + PET_SLEEP_MS - 1)).toBe(false);
    expect(sleepDue(1000, 1000 + PET_SLEEP_MS)).toBe(true);
  });

  it("nextSince keeps, adds, drops and restarts on another member", () => {
    const k1 = petKey("s1", "m1");
    const prev = new Map([
      [k1, 100],
      [petKey("s2", "m2"), 200],
    ]);
    const next = nextSince(prev, [k1, petKey("s3", "m3"), petKey("s2", "m9")], 500);
    expect(next.get(k1)).toBe(100);
    expect(next.get(petKey("s3", "m3"))).toBe(500);
    expect(next.get(petKey("s2", "m9"))).toBe(500);
    expect(next.has(petKey("s2", "m2"))).toBe(false);
  });
});

describe("zzzOps", () => {
  it("three deterministic frames, all pixels above the pet frame top", () => {
    const top = 100;
    for (const frame of [0, 1, 2]) {
      const ops = zzzOps(40, top, frame);
      expect(zzzOps(40, top, frame)).toEqual(ops);
      expect(ops.every((o) => o.y + o.h <= top)).toBe(true);
      expect(new Set(ops.map((o) => o.tone))).toEqual(new Set(["ink", "paper"]));
    }
    expect(zzzOps(40, top, 0)).not.toEqual(zzzOps(40, top, 1));
    expect(zzzOps(40, top, 1)).not.toEqual(zzzOps(40, top, 2));
  });
});
