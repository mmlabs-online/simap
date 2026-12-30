import { describe, expect, it } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "@/lib/sprites/layout";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import { scenesOf } from "@/lib/sprites/scene-spots";
import { walkGrid, type Tile } from "@/lib/sprites/walk-path";
import { createOwnMove } from "./ownMove";
import { createSceneMove, stageTarget, type SceneWorld } from "./sceneMove";

// A lobby with the Tết corner: its places are (3,4), (4,4) and (5,4).
const layout: RoomLayout = {
  w: 10,
  h: 8,
  floors: [],
  seats: [],
  fixtures: [{ id: "t", sprite: "scene.tet", x: 3, y: 3, rotation: 0 }],
};
const grid = walkGrid(layout, registrySpecs);

function setup(over: Partial<SceneWorld> = {}) {
  const asks: { tile: Tile; any: boolean }[] = [];
  const writes: PositionWrite[] = [];
  const stays: PositionWrite[] = [];
  const cues: { tile: Tile; label?: string }[] = [];
  const said: string[] = [];
  const store = createOwnMove({
    now: () => 0,
    onAway: () => {},
    onDestination: (w) => writes.push(w),
  });
  store.sync({
    roomId: "r1",
    ownSeatId: null,
    ownMemberId: "me",
    lobbyWho: { seed: "me", look: null },
    views: {},
    presence: {},
    grid,
    reduced: true,
    transition: false,
    codes: {},
  });
  const scene = createSceneMove({
    read: () => ({
      grid,
      canMove: true,
      ownSeatId: null,
      onAsk: (tile, any) => asks.push({ tile, any }),
      onStay: (w) => stays.push(w),
      textOf: () => ({ full: "full", checkIn: "check in" }),
      ...over,
    }),
    store,
    now: () => 0,
    cue: (tile, label) => cues.push({ tile, label }),
    say: (_scene, t) => said.push(t),
  });
  const rest = () => store.get().motion!.rest;
  return { scene, store, asks, writes, stays, cues, said, rest };
}

const place = (x: number) => ({ x, y: 4 });
const home = { kind: "seat" };

describe("createSceneMove (PRE-17)", () => {
  it.each([
    ["a click on a place", place(5)],
    ["a click on the backdrop", { x: 4, y: 2 }],
    ["the keyboard control", null],
  ])("%s asks exactly once and walks only after the answer", (_name, clicked) => {
    const s = setup();
    s.scene.activate("3,3", clicked);
    expect(s.asks).toHaveLength(1);
    expect(s.asks[0].any).toBe(false);
    expect(s.rest()).toEqual(home);
    expect(s.writes).toEqual([]);
    s.scene.sceneAccepted(s.asks[0].tile);
    expect(s.rest()).toMatchObject({ kind: "sit", tile: s.asks[0].tile, pose: "stand" });
    // The server has it already.
    expect(s.writes).toEqual([]);
  });

  it("409, then a second ask for any place; a final 409 says full and nobody moves", () => {
    const s = setup();
    s.scene.activate("3,3", place(5));
    s.scene.sceneRefused(place(5), false, "spot_taken");
    expect(s.asks).toHaveLength(2);
    expect(s.asks[1]).toMatchObject({ any: true });
    expect(s.asks[1].tile).not.toEqual(place(5));
    expect(s.said).toEqual([]);
    s.scene.sceneRefused(s.asks[1].tile, true, "spot_taken");
    expect(s.asks).toHaveLength(2);
    expect(s.said).toEqual(["full"]);
    expect(s.cues).toEqual([]);
    expect(s.rest()).toEqual(home);
  });

  it("another refusal shows the cue and does not ask again", () => {
    const s = setup();
    s.scene.activate("3,3", place(4));
    s.scene.sceneRefused(place(4), false, "unavailable");
    expect(s.asks).toHaveLength(1);
    expect(s.cues).toEqual([{ tile: place(4), label: undefined }]);
    expect(s.said).toEqual([]);
    expect(s.rest()).toEqual(home);
  });

  it("not checked in: the text, and no ask", () => {
    const s = setup({ canMove: false });
    s.scene.activate("3,3", place(4));
    s.scene.activate("3,3", null);
    expect(s.said).toEqual(["check in", "check in"]);
    expect(s.asks).toEqual([]);
    expect(s.rest()).toEqual(home);
  });

  it("an arrow step refused on a place steps back beside it and asks for the next one", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 4 } });
    s.store.intent({ kind: "step", dir: "w" });
    expect(s.rest()).toMatchObject({ kind: "sit", tile: place(5) });
    s.scene.spotTaken(place(5));
    expect(s.rest()).toMatchObject({ kind: "stand" });
    expect(s.writes.at(-1)).toMatchObject({ kind: "move", sit: false });
    expect(s.cues.map((c) => c.tile)).toEqual([place(5)]);
    expect(s.asks).toHaveLength(1);
    expect(s.asks[0].any).toBe(true);
    expect(s.asks[0].tile).not.toEqual(place(5));
  });

  it("on a place: another free place asks; the own place says stay, so a waiting ask goes", () => {
    const s = setup();
    s.scene.sceneAccepted(place(3));
    s.scene.activate("3,3", place(5));
    expect(s.asks).toEqual([{ tile: place(5), any: false }]);
    s.scene.activate("3,3", place(3));
    expect(s.asks).toHaveLength(1);
    expect(s.stays).toEqual([{ kind: "move", x: 3, y: 4, sit: true }]);
  });
});

describe("createOwnMove stays (PRE-17)", () => {
  it("a move to where the character already is, or is heading, says stay and writes nothing", () => {
    const stays: PositionWrite[] = [];
    const s = setup();
    const writes: PositionWrite[] = [];
    const store = createOwnMove({
      now: () => 0,
      onAway: () => {},
      onDestination: (w) => writes.push(w),
      onStay: (w) => stays.push(w),
    });
    store.sync({
      roomId: "r1",
      ownSeatId: null,
      ownMemberId: "me",
      lobbyWho: { seed: "me", look: null },
      views: {},
      presence: {},
      grid: s.store.get().motion ? grid : null,
      reduced: false,
      transition: false,
      codes: {},
    });
    store.intent({ kind: "seat" });
    store.intent({ kind: "goto", tile: { x: 1, y: 7 } });
    store.intent({ kind: "goto", tile: { x: 1, y: 7 } });
    expect(stays).toEqual([{ kind: "reset" }, { kind: "move", x: 1, y: 7, sit: false }]);
    expect(writes).toEqual([{ kind: "move", x: 1, y: 7, sit: false }]);
    // A held arrow key repeating is not a new wish.
    store.intent({ kind: "step", dir: "e" });
    store.intent({ kind: "step", dir: "e" });
    expect(stays).toHaveLength(2);
  });
});

describe("stageTarget", () => {
  const scenes = scenesOf(layout.fixtures, registrySpecs);
  const at = (over: Partial<Parameters<typeof stageTarget>[0]>) =>
    stageTarget({
      insideControl: false,
      scenes,
      grid,
      tile: { x: 4, y: 2 },
      canMove: true,
      ...over,
    });

  it("a control behind the backdrop keeps its click; a scene comes before the tile action", () => {
    expect(at({})).toBe(scenes[0]);
    expect(at({ canMove: false })).toBe(scenes[0]);
    expect(at({ insideControl: true })).toBe("none");
    expect(at({ tile: { x: 4, y: 5 } })).toBe("tile");
    expect(at({ tile: { x: 4, y: 5 }, canMove: false })).toBe("none");
    expect(at({ scenes: [] })).toBe("tile");
  });
});

describe("two scenes (SIM-308)", () => {
  // A: the Tết corner with places on (0..2,4); B: a second one with places on (6..8,4).
  const two: RoomLayout = {
    ...layout,
    fixtures: [
      { id: "a", sprite: "scene.tet", x: 0, y: 3, rotation: 0 },
      { id: "b", sprite: "scene.tet", x: 6, y: 3, rotation: 0 },
    ],
  };
  const both = walkGrid(two, registrySpecs);
  const A = "0,3";
  const B = "6,3";
  const textOf = (id: string) => ({ full: `full ${id}`, checkIn: `check in ${id}` });

  function world(over: Partial<SceneWorld> = {}) {
    const asks: { tile: Tile; any: boolean }[] = [];
    const stays: PositionWrite[] = [];
    const cues: Tile[] = [];
    const said: [string, string][] = [];
    const live: { grid: SceneWorld["grid"] } = { grid: both };
    const store = createOwnMove({ now: () => 0, onAway: () => {}, onDestination: () => {} });
    store.sync({
      roomId: "r1",
      ownSeatId: null,
      ownMemberId: "me",
      lobbyWho: { seed: "me", look: null },
      views: {},
      presence: {},
      grid: both,
      reduced: true,
      transition: false,
      codes: {},
    });
    const scene = createSceneMove({
      read: () => ({
        grid: live.grid,
        canMove: true,
        ownSeatId: null,
        onAsk: (tile, any) => asks.push({ tile, any }),
        onStay: (w) => stays.push(w),
        textOf,
        ...over,
      }),
      store,
      now: () => 0,
      cue: (tile) => cues.push(tile),
      say: (id, t) => said.push([id, t]),
    });
    const onA = () => {
      scene.sceneAccepted({ x: 1, y: 4 });
    };
    const rest = () => store.get().motion!.rest;
    return { scene, store, asks, stays, cues, said, live, onA, rest };
  }
  const inB = (t: Tile) => t.y === 4 && t.x >= 6;

  it("a full scene says its own text; no other scene is asked for and the member stays", () => {
    const s = world();
    s.onA();
    s.scene.activate(B, null);
    s.scene.sceneRefused(s.asks[0]!.tile, false, "spot_taken");
    s.scene.sceneRefused(s.asks[1]!.tile, true, "spot_taken");
    expect(s.asks).toHaveLength(2);
    expect(s.asks.every((a) => inB(a.tile))).toBe(true);
    expect(s.said).toEqual([[B, `full ${B}`]]);
    expect(s.rest()).toMatchObject({ kind: "sit", tile: { x: 1, y: 4 } });
  });

  it("an arrow step refused on a place asks again in that scene", () => {
    const s = world();
    s.scene.spotTaken({ x: 7, y: 4 });
    expect(s.asks).toHaveLength(1);
    expect(inB(s.asks[0]!.tile)).toBe(true);
  });

  it("not checked in: the text of the scene clicked", () => {
    const s = world({ canMove: false });
    s.scene.activate(B, null);
    expect(s.said).toEqual([[B, `check in ${B}`]]);
  });

  it("a spot no longer in a scene: no new ask and no text", () => {
    const s = world();
    s.scene.activate(B, null);
    s.live.grid = walkGrid(layout, registrySpecs);
    s.scene.sceneRefused(s.asks[0]!.tile, false, "spot_taken");
    s.scene.sceneRefused(s.asks[0]!.tile, true, "spot_taken");
    expect(s.asks).toHaveLength(1);
    expect(s.said).toEqual([]);
  });

  describe("the last click wins", () => {
    it.each([
      ["its backdrop", { x: 1, y: 2 }, undefined],
      ["its keyboard control", null, undefined],
      ["a taken place of it", { x: 0, y: 4 }, new Set(["0,4"])],
    ])("on A with B asked last, a click on %s says stay once", (_name, clicked, taken) => {
      const s = world({ taken });
      s.onA();
      s.scene.activate(B, null);
      s.scene.activate(A, clicked);
      s.scene.activate(A, clicked);
      expect(s.stays).toEqual([{ kind: "move", x: 1, y: 4, sit: true }]);
      expect(s.asks).toHaveLength(1);
    });

    it("with the last ask for the own scene, nothing", () => {
      const s = world();
      s.onA();
      s.scene.activate(A, { x: 2, y: 4 });
      s.scene.activate(A, null);
      expect(s.asks).toHaveLength(1);
      expect(s.stays).toEqual([]);
    });
  });
});

describe("chairRefused (GAM-16, not_your_chair)", () => {
  const room: RoomLayout = {
    w: 10,
    h: 8,
    floors: [],
    seats: [],
    fixtures: [{ id: "x", sprite: "table.xidach.large", x: 1, y: 1, rotation: 0 }],
  };
  const table = walkGrid(room, registrySpecs);
  const chair = { x: 2, y: 1 };

  function seated(world = table) {
    const writes: PositionWrite[] = [];
    const store = createOwnMove({
      now: () => 0,
      onAway: () => {},
      onDestination: (w) => writes.push(w),
    });
    store.sync({
      roomId: "r1",
      ownSeatId: null,
      ownMemberId: "me",
      lobbyWho: { seed: "me", look: null },
      views: {},
      presence: {},
      grid: table,
      ownChair: "2,1",
      reduced: true,
      transition: false,
      codes: {},
    });
    const scene = createSceneMove({
      read: () => ({ grid: world, canMove: true, ownSeatId: null }),
      store,
      now: () => 0,
      cue: () => {},
      say: () => {},
    });
    store.toChair(chair);
    writes.length = 0;
    return { store, scene, writes, rest: () => store.get().motion!.rest };
  }

  it("stands beside the chair and writes that place", () => {
    const s = seated();
    s.scene.chairRefused(chair);
    const rest = s.rest();
    expect(rest).toMatchObject({ kind: "stand" });
    const tile = (rest as { tile: Tile }).tile;
    expect(Math.abs(tile.x - chair.x) + Math.abs(tile.y - chair.y)).toBe(1);
    expect(s.writes).toEqual([{ kind: "move", ...tile, sit: false }]);
  });

  it("goes home when no tile beside the chair is free", () => {
    const free = table.free.slice();
    for (const [x, y] of [
      [1, 1],
      [3, 1],
      [2, 0],
    ])
      free[y! * table.w + x!] = 0;
    const s = seated({ ...table, free });
    s.scene.chairRefused(chair);
    expect(s.rest()).toEqual(home);
    expect(s.writes).toEqual([{ kind: "reset" }]);
  });

  it("a refusal for another spot than the one sat on leaves the character", () => {
    const s = seated();
    s.scene.chairRefused({ x: 4, y: 1 });
    expect(s.rest()).toMatchObject({ kind: "sit", tile: chair });
    expect(s.writes).toEqual([]);
  });

  it("a member who has moved on is left alone", () => {
    const s = seated();
    s.store.intent({ kind: "goto", tile: { x: 9, y: 7 } });
    s.writes.length = 0;
    s.scene.chairRefused(chair);
    expect(s.rest()).toMatchObject({ kind: "stand", tile: { x: 9, y: 7 } });
    expect(s.writes).toEqual([]);
  });
});
