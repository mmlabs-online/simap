import { describe, expect, it } from "vitest";
import type { DepthPainter } from "./depth";
import { mergePetBoxes, petHitBox, petTargets, staticPetTargets } from "./pet-hit";
import type { PetRest } from "./pet";
import { TILE } from "./placement";
import type { SpriteManifest } from "./types";

const frame = (key: string, x: number, y: number, w = 16, h = 16) =>
  ({ type: "frame", layer: "overlay", key, tint: null, x, y, w, h }) as never;
const painter = (id: string, kind: DepthPainter["kind"], ops: unknown[]) =>
  ({ id, kind, baseY: 0, alpha: 1, ops }) as never as DepthPainter;
const body = (x: number, y: number) => [
  frame("pet.shadow", x, y + 10, 16, 6),
  frame("pet.c.sit.s", x, y),
];

describe("petTargets (GAME-042)", () => {
  it("one target per seat from pet and petw:own and petw:remote painters", () => {
    const t = petTargets(
      [
        painter("pet:s1", "pet", body(0, 0)),
        painter("petw:own", "pet", body(32, 0)),
        painter("petw:remote:s3", "pet", body(64, 0)),
        painter("pet:s1", "pet", body(99, 99)),
      ],
      "s2",
    );
    expect(t.map((x) => x.seatId)).toEqual(["s1", "s2", "s3"]);
    expect(t[0].rect).toEqual({ x: 0, y: 0, w: 16, h: 16 });
  });

  it("a flier's box is its drawn body frame, not the shadow (shadow painter skipped)", () => {
    const out = petTargets(
      [
        painter("flyshadow:pet:s1", "pet", [frame("pet.shadow", 0, 40)]),
        painter("pet:s1", "pet", [frame("pet.butterfly.walk.e.0", 5, 6)]),
      ],
      undefined,
    );
    expect(out).toEqual([{ seatId: "s1", rect: { x: 5, y: 6, w: 16, h: 16 } }]);
  });

  it("skips shadow ops and non-pet painters, and unknown petw walker ids", () => {
    const t = petTargets(
      [
        painter("petw:w7", "pet", body(0, 0)),
        painter("zzz:s1", "ambient", [frame("zzz.0", 0, 0)]),
        painter("own", "character", [frame("char", 0, 0)]),
        painter("petw:own", "pet", body(8, 8)),
      ],
      undefined,
    );
    expect(t).toEqual([]);
    const own = petTargets([painter("petw:own", "pet", body(8, 8))], "s1");
    expect(own[0].rect).toEqual({ x: 8, y: 8, w: 16, h: 16 });
  });

  it("returns nothing for a pet painter with no ops", () => {
    expect(petTargets([painter("pet:s1", "pet", [])], "s1")).toEqual([]);
    expect(petTargets([painter("pet:s1", "pet", [frame("pet.shadow", 0, 0)])], "s1")).toEqual([]);
  });
});

describe("petHitBox (GAME-042)", () => {
  const area = { w: 400, h: 300 };
  const origin = { x: 0, y: 0 };
  it("grows a 16 px box to 24 px around its centre at zoom 1", () => {
    expect(petHitBox({ x: 100, y: 100, w: 16, h: 16 }, origin, 1, area)).toEqual({
      left: 96,
      top: 96,
      width: 24,
      height: 24,
    });
  });
  it("scales with zoom without growing past it", () => {
    expect(petHitBox({ x: 100, y: 100, w: 16, h: 16 }, origin, 2, area)).toEqual({
      left: 200,
      top: 200,
      width: 32,
      height: 32,
    });
  });
  it("clamps inside the area at the map edge", () => {
    expect(petHitBox({ x: 0, y: 0, w: 16, h: 16 }, origin, 1, area)).toMatchObject({
      left: 0,
      top: 0,
    });
    const b = petHitBox({ x: 392, y: 292, w: 8, h: 8 }, origin, 1, area);
    expect(b.left + b.width).toBe(400);
    expect(b.top + b.height).toBe(300);
  });
});

describe("staticPetTargets (GAME-042)", () => {
  const manifest = {
    frames: {
      "pet.shiba.sit.s": { w: 16, h: 16, anchor: [-4, -10] },
      "pet.shadow": { w: 16, h: 6, anchor: [-4, 2] },
    },
  } as never as SpriteManifest;
  const rest = (seatId: string, prefix = "pet.shiba", tileX = 2): PetRest =>
    ({ seatId, memberId: "m", prefix, x: tileX, y: 3, dir: "s", tileX, tileY: 3, dx: 0 }) as never;

  it("returns the frame rect of the pet without the shadow", () => {
    const t = staticPetTargets([rest("s1")], manifest);
    expect(t).toEqual([
      { seatId: "s1", rect: { x: 2 * TILE - 4, y: 3 * TILE - 10, w: 16, h: 16 } },
    ]);
  });
  it("a flier's box is the still frame at headY; non-fliers unchanged", () => {
    const m = {
      frames: {
        "pet.butterfly.walk.s.0": { w: 16, h: 16, anchor: [8, 16] },
        "pet.shadow": { w: 16, h: 6, anchor: [8, 16] },
      },
    } as never as SpriteManifest;
    const t = staticPetTargets([rest("s1", "pet.butterfly")], m, (id) => (id === "s1" ? 50 : 0));
    expect(t).toEqual([{ seatId: "s1", rect: { x: 2 * TILE + 8, y: 50 - 2 - 3, w: 16, h: 16 } }]);
  });
  it("returns nothing for a missing frame", () => {
    expect(staticPetTargets([rest("s1", "pet.none")], manifest)).toEqual([]);
  });
});

describe("mergePetBoxes (GAME-042)", () => {
  const b = (left: number) => ({ left, top: 0, width: 24, height: 24 });
  const statics = new Map([
    ["s1", b(1)],
    ["s2", b(2)],
  ]);
  it("keeps the static boxes when the live report is empty or only has the own pet", () => {
    expect([...mergePetBoxes(statics, new Map())]).toEqual([...statics]);
    const m = mergePetBoxes(statics, new Map([["own", b(9)]]));
    expect([...m.keys()]).toEqual(["s1", "s2", "own"]);
  });
  it("does not double a pet drawn by both layers: one box per seat, live wins", () => {
    const m = mergePetBoxes(statics, new Map([["s1", b(7)]]));
    expect(m.size).toBe(2);
    expect(m.get("s1")).toEqual(b(7));
  });
});

describe("petTargets on the arena (GAM-11)", () => {
  it("arena: painters give no click target", () => {
    const list = [
      painter("arena:left", "pet", body(0, 0)),
      painter("arena:right", "pet", body(32, 0)),
      painter("arena:fx:left", "ambient", []),
    ];
    expect(petTargets(list, "s1")).toEqual([]);
  });
});
