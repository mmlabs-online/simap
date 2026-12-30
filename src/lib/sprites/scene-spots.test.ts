import { describe, expect, it } from "vitest";
import { registrySpecs } from "./item-spec";
import type { RoomLayout } from "./layout";
import { atLobby, moveTo, type Motion } from "./move";
import {
  inScene,
  sceneAsk,
  sceneAt,
  sceneIdAt,
  scenePlaces,
  scenesOf,
  sceneSpotOf,
} from "./scene-spots";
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
  sceneAsk({ grid, scene: "3,3", motion, now: 0, ownSeatId: null, taken, clicked, refused });
const want = (x: number, any = false) => ({ kind: "ask", tile: { x, y: 4 }, any });

describe("scenesOf", () => {
  it("covers the footprint and 64 px above it, clipped at the room top", () => {
    const s = scenesOf(layout().fixtures, registrySpecs)[0]!;
    expect(s).toEqual({ id: "3,3", key: "scene.tet", x: 96, y: 32, w: 96, h: 128 });
    expect(scenesOf(layout(3, 1).fixtures, registrySpecs)[0]).toMatchObject({ y: 0, h: 96 });
    expect(scenesOf([], registrySpecs)).toEqual([]);
    for (const t of [
      { x: 3, y: 4 },
      { x: 4, y: 1 },
    ])
      expect(inScene(s, t)).toBe(true);
    expect(inScene(s, { x: 4, y: 5 })).toBe(false);
    expect(inScene(s, { x: 6, y: 4 })).toBe(false);
  });

  it("the places are the three front tiles, leftmost first", () => {
    expect(scenePlaces(grid, "3,3").map((t) => t.x)).toEqual([3, 4, 5]);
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
        scene: "3,3",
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

describe("several scenes in one room (SIM-308)", () => {
  const fx = (id: string, sprite: string, x: number, y: number) => ({
    id,
    sprite,
    x,
    y,
    rotation: 0 as const,
  });
  const room = (...fixtures: ReturnType<typeof fx>[]): RoomLayout => ({
    w: 10,
    h: 8,
    floors: [],
    seats: [],
    fixtures,
  });
  // Two corners, one right behind the other: the front one's picture covers the rear one's footprint.
  const two = room(fx("front", "scene.tet", 3, 4), fx("rear", "scene.tet", 3, 2));
  const both = walkGrid(two, registrySpecs);
  const scenes = scenesOf(two.fixtures, registrySpecs);
  const askFor = (scene: string, motion: Motion, clicked: Tile | null, taken = new Set<string>()) =>
    sceneAsk({ grid: both, scene, motion, now: 0, ownSeatId: null, taken, clicked });
  const onRear: Motion = {
    ...standing(0, 0),
    rest: { kind: "sit", tile: { x: 3, y: 3 }, dir: "s", pose: "stand" },
  };

  it("are ordered by row, then column, whatever the fixture order", () => {
    const l = room(
      fx("c", "scene.tet.bench", 0, 3),
      fx("b", "scene.tet", 5, 0),
      fx("a", "scene.tet", 0, 0),
    );
    expect(scenesOf(l.fixtures, registrySpecs).map((s) => s.id)).toEqual(["0,0", "5,0", "0,3"]);
  });

  it("have different ids when both picture areas are clipped at the same point", () => {
    const [a, b] = scenesOf(
      room(fx("a", "scene.tet", 0, 0), fx("b", "scene.tet", 0, 2)).fixtures,
      registrySpecs,
    );
    expect([a!.x, a!.y]).toEqual([b!.x, b!.y]);
    expect(a!.id).not.toBe(b!.id);
  });

  it("a tile is for the scene whose place it is, else the one drawn in front", () => {
    const at = (x: number, y: number) => sceneAt(scenes, both, { x, y })?.id ?? null;
    for (const x of [3, 4, 5]) {
      expect(at(x, 3)).toBe("3,2");
      expect(at(x, 5)).toBe("3,4");
      expect(at(x, 2)).toBe("3,4");
    }
    expect(at(4, 0)).toBe("3,2");
    expect(at(7, 3)).toBeNull();
    expect(sceneIdAt(both, { x: 4, y: 2 })).toBeNull();
  });

  it("asks only for a place of the scene asked for", () => {
    const front = { kind: "ask", tile: { x: 3, y: 5 }, any: false };
    // From the rear scene: the backdrop, the keyboard and a place of the front one.
    expect(askFor("3,4", onRear, { x: 4, y: 2 })).toEqual(front);
    expect(askFor("3,4", onRear, null)).toEqual(front);
    expect(askFor("3,4", onRear, { x: 4, y: 5 })).toEqual({
      ...front,
      tile: { x: 4, y: 5 },
    });
    // The front one looks full: any place of it, never one of the other.
    const full = new Set(["3,5", "4,5", "5,5"]);
    expect(askFor("3,4", standing(0, 0), null, full)).toMatchObject({
      any: true,
      tile: { y: 5 },
    });
    expect(askFor("3,2", onRear, { x: 4, y: 0 })).toEqual({ kind: "none" });
  });
});
