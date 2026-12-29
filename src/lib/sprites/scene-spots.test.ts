import { describe, expect, it } from "vitest";
import { registrySpecs } from "./item-spec";
import type { RoomLayout } from "./layout";
import { atLobby, moveTo, type Motion } from "./move";
import { inScene, sceneAsk, sceneOf, scenePlaces, sceneSpotOf } from "./scene-spots";
import { walkGrid, type Tile } from "./walk-path";

const layout = (x = 3, y = 3): RoomLayout => ({
  w: 10,
  h: 8,
  floors: [],
  seats: [],
  fixtures: [{ id: "t", sprite: "scene.tet", x, y, rotation: 0 }],
});
const grid = walkGrid(layout(), registrySpecs);
const who = { seed: "m1", look: null };
const standing = (x: number, y: number): Motion => ({
  ...atLobby(who, { x: 0, y: 7 }),
  rest: { kind: "stand", tile: { x, y }, dir: "s" },
});
const inSpot = (x: number): Motion => ({
  ...standing(0, 0),
  rest: { kind: "sit", tile: { x, y: 4 }, dir: "s", pose: "stand" },
});
const key = (...xs: number[]) => new Set(xs.map((x) => `${x},4`));
const ask = (motion: Motion, clicked: Tile | null, taken = key(), refused?: Tile) =>
  sceneAsk({ grid, motion, now: 0, ownSeatId: null, taken, clicked, refused });
const want = (x: number, any = false) => ({ kind: "ask", tile: { x, y: 4 }, any });

describe("sceneOf", () => {
  it("covers the footprint and 64 px above it, clipped at the room top", () => {
    const s = sceneOf(layout().fixtures, registrySpecs)!;
    expect(s).toEqual({ key: "scene.tet", x: 96, y: 32, w: 96, h: 128 });
    expect(sceneOf(layout(3, 1).fixtures, registrySpecs)).toMatchObject({ y: 0, h: 96 });
    expect(sceneOf([], registrySpecs)).toBeNull();
    for (const t of [
      { x: 3, y: 4 },
      { x: 4, y: 1 },
    ])
      expect(inScene(s, t)).toBe(true);
    expect(inScene(s, { x: 4, y: 5 })).toBe(false);
    expect(inScene(s, { x: 6, y: 4 })).toBe(false);
  });

  it("the places are the three front tiles, leftmost first", () => {
    expect(scenePlaces(grid).map((t) => t.x)).toEqual([3, 4, 5]);
  });
});

describe("sceneAsk", () => {
  it("takes the shortest path, the leftmost on a tie, and the clicked free place", () => {
    expect(ask(standing(7, 4), null)).toEqual(want(5));
    expect(ask(standing(4, 6), null)).toEqual(want(4));
    expect(ask(standing(4, 6), null, key(4))).toEqual(want(3));
    expect(ask(standing(7, 4), { x: 3, y: 4 })).toEqual(want(3));
    // the backdrop and a taken place count as "anywhere else"
    expect(ask(standing(7, 4), { x: 4, y: 2 })).toEqual(want(5));
    expect(ask(standing(7, 4), { x: 5, y: 4 }, key(5))).toEqual(want(4));
  });

  it("asks for any place when none looks free, and after a refusal", () => {
    expect(ask(standing(7, 4), null, key(3, 4, 5))).toEqual(want(5, true));
    expect(ask(standing(7, 4), null, key(), { x: 5, y: 4 })).toEqual(want(4, true));
    expect(ask(standing(7, 4), null, key(3, 4), { x: 5, y: 4 })).toEqual(want(5, true));
  });

  it("in the scene already, only a click on another free place acts", () => {
    expect(ask(inSpot(3), null)).toEqual({ kind: "none" });
    expect(ask(inSpot(3), { x: 3, y: 4 })).toEqual({ kind: "none" });
    expect(ask(inSpot(3), { x: 4, y: 2 })).toEqual({ kind: "none" });
    expect(ask(inSpot(3), { x: 4, y: 4 }, key(4))).toEqual({ kind: "none" });
    expect(ask(inSpot(3), { x: 5, y: 4 })).toEqual(want(5));
  });

  it("no path to any place is unreachable", () => {
    const walled = walkGrid(
      {
        ...layout(),
        fixtures: [
          ...layout().fixtures,
          ...[3, 4, 5].map((x) => ({
            id: `d${x}`,
            sprite: "bin.trash",
            x,
            y: 5,
            rotation: 0 as const,
          })),
          { id: "w", sprite: "bin.trash", x: 2, y: 4, rotation: 0 },
          { id: "e", sprite: "bin.trash", x: 6, y: 4, rotation: 0 },
        ],
      },
      registrySpecs,
    );
    expect(
      sceneAsk({
        grid: walled,
        motion: standing(0, 0),
        now: 0,
        ownSeatId: null,
        clicked: null,
      }),
    ).toMatchObject({ kind: "unreachable" });
  });

  it("sceneSpotOf is the place stood on or walked to", () => {
    const r = moveTo(
      standing(7, 4),
      { kind: "sit", spot: { x: 4, y: 4 } },
      { grid, now: 0, reduced: false, transition: false },
    );
    expect(sceneSpotOf(r.motion, grid)).toEqual({ x: 4, y: 4 });
    expect(sceneSpotOf(standing(4, 6), grid)).toBeNull();
    expect(sceneSpotOf(null, grid)).toBeNull();
  });
});
