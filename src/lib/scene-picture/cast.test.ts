import { describe, expect, it } from "vitest";
import { registrySpecs } from "../sprites/item-spec";
import type { RoomLayout } from "../sprites/layout";
import { atLobby, type Motion } from "../sprites/move";
import { scenesOf } from "../sprites/scene-spots";
import type { ActiveWalk } from "../sprites/walk";
import { walkGrid } from "../sprites/walk-path";
import { ownPlaceKey, sceneCast } from "./cast";

const layout = (sprite = "scene.tet", x = 3): RoomLayout => ({
  w: 10,
  h: 8,
  floors: [],
  seats: [],
  fixtures: [{ id: "t", sprite, x, y: 3, rotation: 0 }],
});
const grid = walkGrid(layout(), registrySpecs);
const sceneOf = (l: RoomLayout) => scenesOf(l.fixtures, registrySpecs)[0]!;
const scene = sceneOf(layout());

const base = (seed: string): Motion =>
  atLobby({ seed, look: null, pet: "pet.shiba" }, { x: 0, y: 7 });
const on = (seed: string, x: number, pose: "stand" | "sit" = "stand"): Motion => ({
  ...base(seed),
  rest: { kind: "sit", tile: { x, y: 4 }, dir: "s", ...(pose === "stand" ? { pose } : {}) },
});
/** 800 ms of walking, then 200 ms of the pet's bridge. */
const walk = (mode: ActiveWalk["mode"] = "move"): ActiveWalk => ({
  id: "w",
  seed: "w",
  kind: "walk",
  mode,
  who: { seed: "w", look: null },
  path: [
    { x: 3, y: 5 },
    { x: 3, y: 4 },
  ],
  t0: 0,
  duration: 1000,
  leadMs: 0,
  tailMs: 0,
  startPose: null,
  endPose: null,
  hideSeat: null,
  petTailMs: 200,
});
const ids = (list: Motion[]) => list.map((m) => m.memberId);

describe("sceneCast", () => {
  it("has who stands or sits on a place, left to right, and nobody else", () => {
    const others = [
      on("right", 5, "sit"),
      { ...base("seat"), seatId: "s1", spawn: undefined },
      { ...base("floor"), rest: { kind: "stand", tile: { x: 2, y: 4 }, dir: "s" } } as Motion,
      { ...base("sofa"), rest: { kind: "sit", tile: { x: 8, y: 6 }, dir: "s" } } as Motion,
      on("left", 3),
    ];
    expect(ids(sceneCast(on("me", 4), others, grid, 0))).toEqual(["left", "me", "right"]);
    expect(ids(sceneCast(null, others, grid, 0))).toEqual(["left", "right"]);
  });

  it("leaves out who is walking in or out, and keeps one whose pet is still arriving", () => {
    const walking = { ...on("in", 3), walk: walk() };
    expect(sceneCast(walking, [], grid, 500)).toEqual([]);
    const out = { ...on("out", 3), walk: walk("out") };
    expect(sceneCast(out, [], grid, 900)).toEqual([]);
    for (const now of [900, 5000]) {
      const [m] = sceneCast(walking, [], grid, now);
      expect(m).toMatchObject({ memberId: "in", walk: null });
    }
  });

  it("one person per place, the own character first", () => {
    expect(ids(sceneCast(on("me", 3), [on("held", 3)], grid, 0))).toEqual(["me"]);
  });
});

describe("ownPlaceKey", () => {
  it("is null while walking, off a place or without a scene", () => {
    expect(ownPlaceKey("r", scene, { ...on("me", 3), walk: walk() }, grid)).toBeNull();
    expect(ownPlaceKey("r", scene, base("me"), grid)).toBeNull();
    expect(ownPlaceKey("r", null, on("me", 3), grid)).toBeNull();
    expect(ownPlaceKey("r", scene, null, grid)).toBeNull();
    expect(ownPlaceKey("r", scene, on("me", 3), null)).toBeNull();
  });

  it("changes with the room, the scene and the place", () => {
    const key = ownPlaceKey("r", scene, on("me", 4), grid);
    expect(key).not.toBeNull();
    expect(ownPlaceKey("r", scene, on("me", 4), grid)).toBe(key);
    const bench = sceneOf(layout("scene.tet.bench"));
    const moved = sceneOf(layout("scene.tet", 4));
    const others = [
      ownPlaceKey("other", scene, on("me", 4), grid),
      ownPlaceKey("r", bench, on("me", 4), grid),
      ownPlaceKey("r", moved, on("me", 4), grid),
      ownPlaceKey("r", scene, on("me", 5), grid),
    ];
    for (const other of others) expect(other).not.toBe(key);
  });

  it("differs between two scenes of the same kind (SIM-308)", () => {
    const two: RoomLayout = {
      ...layout(),
      fixtures: [...layout().fixtures, { id: "u", sprite: "scene.tet", x: 6, y: 3, rotation: 0 }],
    };
    const both = walkGrid(two, registrySpecs);
    const [left, right] = scenesOf(two.fixtures, registrySpecs);
    expect(ownPlaceKey("r", left!, on("me", 3), both)).not.toBe(
      ownPlaceKey("r", right!, on("me", 6), both),
    );
  });
});
