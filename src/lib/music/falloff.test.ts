import { describe, expect, it } from "vitest";
import type { ItemSpecLookup } from "@/lib/sprites/item-spec";
import { atLobby, type Motion } from "@/lib/sprites/move";
import type { WalkGrid } from "@/lib/sprites/walk-path";
import {
  distanceToFootprint,
  falloffGain,
  finalGain,
  jukeboxRect,
  listenGain,
  listenerOf,
  listenerRestTile,
} from "./falloff";

describe("falloffGain", () => {
  it("is 1, 1, 0.5, 0, 0 at 0, 2, 7, 12, 13", () => {
    expect([0, 2, 7, 12, 13].map(falloffGain)).toEqual([1, 1, 0.5, 0, 0]);
  });
  it("is continuous, non-increasing, bounded, NaN safe", () => {
    expect(falloffGain(2 + 1e-9)).toBeCloseTo(1, 6);
    expect(falloffGain(12 - 1e-9)).toBeCloseTo(0, 6);
    let prev = 1;
    for (let d = 0; d <= 15; d += 0.25) {
      const g = falloffGain(d);
      expect(g).toBeLessThanOrEqual(prev);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
      prev = g;
    }
    expect(falloffGain(Number.NaN)).toBe(0);
    expect(falloffGain(-3)).toBe(1);
  });
});

describe("distanceToFootprint", () => {
  const one = { x: 10, y: 10, w: 1, d: 1 };
  it("is 0 on or inside the footprint", () => {
    expect(distanceToFootprint({ x: 10, y: 10 }, one)).toBe(0);
    expect(distanceToFootprint({ x: 12, y: 11 }, { x: 10, y: 10, w: 3, d: 2 })).toBe(0);
  });
  it("is 1 beside each of the four sides", () => {
    for (const p of [
      { x: 9, y: 10 },
      { x: 11, y: 10 },
      { x: 10, y: 9 },
      { x: 10, y: 11 },
    ]) {
      expect(distanceToFootprint(p, one)).toBe(1);
    }
  });
  it("handles diagonals, multi-tile rects and fractional points", () => {
    expect(distanceToFootprint({ x: 9, y: 9 }, one)).toBeCloseTo(Math.SQRT2, 10);
    expect(distanceToFootprint({ x: 6, y: 6 }, { x: 10, y: 10, w: 2, d: 1 })).toBeCloseTo(
      Math.hypot(4, 4),
      10,
    );
    expect(distanceToFootprint({ x: 8.5, y: 10 }, one)).toBeCloseTo(1.5, 10);
  });
});

describe("listenGain", () => {
  const rect = { x: 10, y: 10, w: 1, d: 1 };
  it("a jukebox: no character hears 30%, also with no rect", () => {
    expect(listenGain({ spatial: true, rect, listener: null })).toBe(0.3);
    expect(listenGain({ spatial: true, rect: null, listener: null })).toBe(0.3);
  });
  it("a jukebox: unknown or no rect is silent, a tile follows the falloff", () => {
    expect(listenGain({ spatial: true, rect, listener: "unknown" })).toBe(0);
    expect(listenGain({ spatial: true, rect: null, listener: { x: 1, y: 1 } })).toBe(0);
    expect(listenGain({ spatial: true, rect, listener: { x: 17, y: 10 } })).toBe(0.5);
  });
  it("a lounge is always 1: far, null listener, unknown listener, no rect", () => {
    expect(listenGain({ spatial: false, rect, listener: { x: 0, y: 0 } })).toBe(1);
    expect(listenGain({ spatial: false, rect, listener: null })).toBe(1);
    expect(listenGain({ spatial: false, rect, listener: "unknown" })).toBe(1);
    expect(listenGain({ spatial: false, rect: null, listener: { x: 0, y: 0 } })).toBe(1);
  });
});

describe("jukeboxRect", () => {
  const spec = (w: number, h: number) =>
    ({ w, h, directional: false, rotations: [0, 90, 180, 270] }) as never;
  const specs: ItemSpecLookup = (k) => (k === "jukebox" ? spec(1, 1) : null);
  const fx = (sprite: string, x: number, y: number, rotation: 0 | 90 = 0) => ({
    id: `${sprite}${x}`,
    sprite,
    x,
    y,
    rotation,
  });
  it("none gives null", () => {
    expect(jukeboxRect([fx("plant", 1, 1)], specs)).toBeNull();
  });
  it("a 1x1 jukebox", () => {
    expect(jukeboxRect([fx("jukebox", 4, 5)], specs)).toEqual({ x: 4, y: 5, w: 1, d: 1 });
  });
  it("a resized 2x3 jukebox at rotation 90 swaps to w 3, d 2", () => {
    const s: ItemSpecLookup = () => spec(2, 3);
    expect(jukeboxRect([fx("jukebox", 4, 5, 90)], s)).toEqual({ x: 4, y: 5, w: 3, d: 2 });
  });
  it("two jukeboxes give the first; an unknown spec gives null", () => {
    expect(jukeboxRect([fx("jukebox", 1, 1), fx("jukebox", 8, 8)], specs)?.x).toBe(1);
    expect(jukeboxRect([fx("jukebox", 1, 1)], () => null)).toBeNull();
  });
});

describe("listenerRestTile", () => {
  const spots = { s1: { x: 3, y: 4, dir: "s", pose: "sit" } } as unknown as WalkGrid["spots"];
  const m = (rest: Motion["rest"]) => ({ seatId: "s1", rest }) as unknown as Motion;
  it("stand and sit give the rest tile", () => {
    expect(
      listenerRestTile(m({ kind: "stand", tile: { x: 7, y: 8 }, dir: "s" }), spots, "s1"),
    ).toEqual({
      x: 7,
      y: 8,
    });
    expect(
      listenerRestTile(m({ kind: "sit", tile: { x: 5, y: 6 }, dir: "s" }), spots, "s1"),
    ).toEqual({
      x: 5,
      y: 6,
    });
  });
  it("seat and a null motion give the seat spot, no spot gives null", () => {
    expect(listenerRestTile(m({ kind: "seat" }), spots, "s1")).toEqual({ x: 3, y: 4 });
    expect(listenerRestTile(null, spots, "s1")).toEqual({ x: 3, y: 4 });
    expect(listenerRestTile(null, spots, "nope")).toBeNull();
  });
});

describe("listenerOf", () => {
  it("not steering is null", () => {
    expect(
      listenerOf({ steer: false, roomId: "r", report: { roomId: "r", tile: { x: 1, y: 1 } } }),
    ).toBeNull();
  });
  it("steering with no report or another room's report is unknown", () => {
    expect(listenerOf({ steer: true, roomId: "r", report: null })).toBe("unknown");
    expect(listenerOf({ steer: true, roomId: "r", report: { roomId: "q", tile: null } })).toBe(
      "unknown",
    );
  });
  it("a report for this room gives its tile or null", () => {
    expect(
      listenerOf({ steer: true, roomId: "r", report: { roomId: "r", tile: { x: 2, y: 3 } } }),
    ).toEqual({
      x: 2,
      y: 3,
    });
    expect(
      listenerOf({ steer: true, roomId: "r", report: { roomId: "r", tile: null } }),
    ).toBeNull();
  });
});

describe("finalGain", () => {
  it("multiplies the volume by the source level", () => {
    expect(finalGain(0.5, 0.5)).toBe(0.25);
    expect(finalGain(0.5, 0.3)).toBeCloseTo(0.15);
  });
  it("a lounge (base 1) is the volume alone; volume 0 is silent", () => {
    expect(finalGain(0.4, 1)).toBe(0.4);
    expect(finalGain(0, 1)).toBe(0);
  });
  it("clamps to 0..1 and NaN gives 0", () => {
    expect(finalGain(2, 1)).toBe(1);
    expect(finalGain(-0.5, 1)).toBe(0);
    expect(finalGain(Number.NaN, 1)).toBe(0);
    expect(finalGain(1, Number.NaN)).toBe(0);
  });
});

describe("listenerRestTile in a lobby", () => {
  it("FA1 a lobby motion at home gives its spawn tile", () => {
    const m = atLobby({ seed: "m1", look: null }, { x: 3, y: 2 });
    expect(listenerRestTile(m, {}, null)).toEqual({ x: 3, y: 2 });
    expect(listenerRestTile(null, {}, null)).toBeNull();
  });
});
