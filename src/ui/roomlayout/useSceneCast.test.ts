import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { LayoutItem, RoomLayout } from "@/lib/sprites/layout";
import { atLobby, type Motion } from "@/lib/sprites/move";
import { offSeatRests } from "@/lib/sprites/pet-follow";
import { scenesOf } from "@/lib/sprites/scene-spots";
import { walkGrid } from "@/lib/sprites/walk-path";
import type { Atlas } from "./loadAtlas";
import { readSceneCast, type SceneCastInput } from "./useSceneCast";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
);
const atlas = { manifest, image: {} } as unknown as Atlas;
const at = (sprite: string, x: number, y: number) => ({
  id: `${sprite}-${x}-${y}`,
  sprite,
  x,
  y,
  rotation: 0 as const,
});

function input(sprite = "scene.tet") {
  const layout: RoomLayout = {
    w: 10,
    h: 8,
    floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 10, h: 8 }],
    seats: [{ ...at("desk.single", 1, 1), id: "s1", code: "A1" }],
    fixtures: [at("decor.tet.mai", 1, 4), at(sprite, 3, 3)],
  };
  const grid = walkGrid(layout, registrySpecs);
  const me: Motion = {
    ...atLobby({ seed: "m1", look: null, pet: "pet.shiba" }, { x: 0, y: 7 }),
    rest: {
      kind: "sit",
      tile: { x: 4, y: 4 },
      dir: "s",
      ...(sprite === "scene.tet" ? { pose: "stand" as const } : {}),
    },
  };
  const scenes = scenesOf(layout.fixtures, registrySpecs);
  const o: SceneCastInput = {
    roomId: "r",
    layout,
    specs: registrySpecs,
    atlas,
    grid,
    scenes,
    canMove: true,
    own: me,
    others: [],
    offSeat: offSeatRests([me], grid, undefined),
    seatViews: {},
    lobby: [{ memberId: "m1", name: "Trần Đức Anh" }],
  };
  return o;
}

const row = (name: string): LayoutItem =>
  ({
    builtinKey: "scene.tet",
    name,
    kind: "fixture",
    w: 3,
    h: 2,
    directional: false,
    art: { s: { hasImage: false, imageVersion: 0, sprite: null } },
  }) as unknown as LayoutItem;

describe("readSceneCast", () => {
  it("has the scene alone, the people on it with their pets, and the own place", () => {
    const cast = readSceneCast(input(), 0)!;
    const keys = cast.scene.ops.flatMap((o) => (o.type === "frame" ? [o.key] : []));
    expect(keys).toEqual(["scene.tet"]);
    expect(cast.scene.ops).toHaveLength(1);
    expect(cast.people.map((p) => p.kind).sort()).toEqual(["character", "pet"]);
    expect(cast.members).toEqual([{ x: 144, name: "Trần Đức Anh" }]);
    expect(cast.itemName).toBe("Tết corner");
    expect(cast.place).toBe("r|scene.tet|96,32|4,4");
    expect(readSceneCast({ ...input(), canMove: false }, 0)!.place).toBeNull();
  });

  it("names a seated member from the seat and a nameless one as the map does", () => {
    const o = input();
    const seated = { ...o.own!, seatId: "s1" };
    const views = { s1: { state: "occupied" as const, avatarSeed: "m1", name: "Lê", look: null } };
    expect(readSceneCast({ ...o, own: seated, seatViews: views }, 0)!.members[0].name).toBe("Lê");
    expect(readSceneCast({ ...o, lobby: [] }, 0)!.members[0].name).not.toBe("");
  });

  it("takes the name an Admin gave the item", () => {
    expect(readSceneCast({ ...input(), items: [row("Góc Tết")] }, 0)!.itemName).toBe("Góc Tết");
  });

  it("hides a pet that rests behind the scene by the scene", () => {
    const o = input("scene.tet.bench");
    const rest = o.offSeat!.m1;
    const offSeat = { m1: { ...rest, tileX: 4, tileY: 3, dx: 0 } };
    const cast = readSceneCast({ ...o, offSeat }, 0)!;
    const pet = cast.people.find((p) => p.kind === "pet")!;
    expect(pet.mask?.map((op) => (op.type === "frame" ? op.key : op.type))).toEqual([
      "scene.tet.bench",
    ]);
  });

  it("lifts a flying pet in front of its owner", () => {
    const o = input();
    const me = { ...o.own!, who: { ...o.own!.who, pet: "pet.butterfly" } };
    const cast = readSceneCast({ ...o, own: me }, 0)!;
    const owner = cast.people.find((p) => p.kind === "character")!;
    const flier = cast.people.find((p) => p.id.startsWith("petw:"))!;
    expect(cast.people.indexOf(flier)).toBeGreaterThan(cast.people.indexOf(owner));
    expect(flier.ops[0].y).toBeLessThan(Math.min(...owner.ops.map((op) => op.y)) - 6);
  });

  it("is null without the art, the scene, its frame or anyone on it", () => {
    const o = input();
    expect(readSceneCast({ ...o, atlas: null }, 0)).toBeNull();
    expect(readSceneCast({ ...o, scenes: [] }, 0)).toBeNull();
    expect(readSceneCast({ ...o, own: null }, 0)).toBeNull();
    const { "scene.tet": _, ...frames } = manifest.frames;
    const bare = { ...atlas, manifest: { ...manifest, frames } };
    expect(readSceneCast({ ...o, atlas: bare }, 0)).toBeNull();
  });

  it.each(["scene.tet", "scene.tet.bench"])(
    "with a second scene (%s), has only the own scene's art, people, pets and name (SIM-308)",
    (second) => {
      const o = input();
      const layout = { ...o.layout, fixtures: [...o.layout.fixtures, at(second, 6, 3)] };
      const grid = walkGrid(layout, registrySpecs);
      const there: Motion = {
        ...atLobby({ seed: "m2", look: null, pet: "pet.dino" }, { x: 0, y: 7 }),
        rest: {
          kind: "sit",
          tile: { x: 7, y: 4 },
          dir: "s",
          ...(second === "scene.tet" ? { pose: "stand" as const } : {}),
        },
      };
      const both = {
        ...o,
        layout,
        grid,
        scenes: scenesOf(layout.fixtures, registrySpecs),
        others: [there],
        offSeat: offSeatRests([o.own!, there], grid, undefined),
        lobby: [...o.lobby!, { memberId: "m2", name: "Lê" }],
      };
      const mine = readSceneCast(both, 0)!;
      expect(mine.scene.ops).toHaveLength(1);
      expect(mine.members).toEqual([{ x: 144, name: "Trần Đức Anh" }]);
      expect(mine.people).toHaveLength(2);
      expect(mine.itemName).toBe("Tết corner");
      const theirs = readSceneCast({ ...both, own: there, others: [o.own!] }, 0)!;
      expect(theirs.members).toEqual([{ x: 240, name: "Lê" }]);
      expect(theirs.people).toHaveLength(2);
      expect(theirs.itemName).toBe(second === "scene.tet" ? "Tết corner" : "Tết bamboo bench");
      expect(theirs.place).not.toBe(mine.place);
      // In neither scene, there is no picture to choose.
      expect(readSceneCast({ ...both, own: null }, 0)).toBeNull();
    },
  );
});
