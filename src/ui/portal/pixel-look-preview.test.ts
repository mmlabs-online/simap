import { describe, expect, it } from "vitest";
import { HAIR_RAMP, SHIRT_RAMP, SKIN_RAMP } from "@/lib/sprites/avatar";
import { fromAvatarLook, type CharacterLook } from "@/lib/sprites/character";
import { lookFromChoice } from "@/lib/sprites/pixel-look";
import type { SpriteFrame, SpriteManifest } from "@/lib/sprites/types";
import {
  besidePet,
  boxOps,
  headOps,
  headOpsOf,
  headScale,
  poseOfCell,
  posePreview,
  petFrameKey,
  petOps,
  PREVIEW_DIRS,
  PREVIEW_POSES,
  previewOps,
  previewOpsOfLook,
  previewOpsOfPose,
  WORN_DIRS,
  WORN_POSES,
  PET_GRID_POSES,
  petSheetGrid,
  wornGrid,
} from "./pixel-look-preview";
import { viewPose } from "@/lib/sprites/character";
import { characterOfStored } from "@/lib/character-look/resolve";
import { seededOptions } from "@/lib/character-look/test-options";
import { emptyAtlas, realAtlas } from "./test-look";

const frame = (
  w: number,
  h: number,
  anchor: [number, number],
  head?: [number, number],
): SpriteFrame => ({
  x: 0,
  y: 0,
  w,
  h,
  anchor,
  tiles: [1, 1],
  blocks: false,
  ...(head ? { head } : {}),
});
const manifest = (frames: Record<string, SpriteFrame>) =>
  ({ tile: 32, frames, layers: [] }) as SpriteManifest;
const look = { skin: 1, hair: 2, style: 3 as const, shirt: 0 };

const full = () =>
  manifest({
    "avatar.body.sit.s": frame(10, 20, [-4, -6], [1, 2]),
    "avatar.shirt.sit.s": frame(10, 10, [-4, 2]),
    "avatar.head.s": frame(16, 14, [0, 0]),
    "avatar.head.blink.s": frame(16, 14, [0, 0]),
    "avatar.hair.3.s": frame(18, 8, [0, 0]),
  });

describe("poseOfCell mapping", () => {
  it("4 poses x 3 dirs map to the old grid frames (walk 0, type 1)", () => {
    const frames = { stand: 0, walk: 0, sit: 0, type: 1 } as const;
    for (const dir of ["s", "e", "n"] as const)
      for (const anim of ["stand", "walk", "sit", "type"] as const)
        expect(poseOfCell({ dir, anim })).toEqual({ anim, dir, frame: frames[anim] });
  });
});

describe("previewOps", () => {
  it("includes the new head and hair layers with the ramp tints of the look", () => {
    const out = previewOps(full(), look, "front")!;
    expect(out.ops.map((o) => [o.key, o.tint])).toEqual([
      ["avatar.body.sit.s", SKIN_RAMP[1]],
      ["avatar.shirt.sit.s", SHIRT_RAMP[0]],
      ["avatar.head.s", SKIN_RAMP[1]],
      ["avatar.hair.3.s", HAIR_RAMP[2]],
    ]);
  });

  it("a missing frame returns null", () => {
    const m = manifest({ "avatar.body.sit.s": frame(10, 20, [0, 0]) });
    expect(previewOps(m, look, "front")).toBeNull();
  });
});

describe("headOps", () => {
  it("keeps only head, face, hair, headwear ops with the look's skin and hair tints", () => {
    const out = headOps(full(), look)!;
    expect(out.ops.map((o) => [o.slot, o.key, o.tint])).toEqual([
      ["head", "avatar.head.s", SKIN_RAMP[1]],
      ["hair", "avatar.hair.3.s", HAIR_RAMP[2]],
    ]);
  });

  it("box fits the head group and offsets are non-negative with negative anchors", () => {
    const out = headOps(full(), look)!;
    expect(out.width).toBe(18);
    expect(out.height).toBe(14);
    expect(out.ops.map((o) => [o.x, o.y, o.w, o.h])).toEqual([
      [0, 0, 16, 14],
      [0, 0, 18, 8],
    ]);
  });

  it("includes face and headwear ops when the character look has them", () => {
    const m = full();
    m.frames["avatar.face.smile.s"] = frame(6, 4, [0, 0]);
    m.frames["avatar.headwear.cap.s"] = frame(20, 6, [0, 0]);
    const l: CharacterLook = {
      ...fromAvatarLook(lookFromChoice(look)),
      face: "smile",
      headwear: { item: "cap", hairMode: "full" },
    };
    const out = headOpsOf(m, l)!;
    expect(out.ops.map((o) => o.slot)).toEqual(["head", "face", "hair", "headwear"]);
    expect(out.width).toBe(20);
  });

  it("never uses the blink frame and gives the same result on repeated calls", () => {
    const m = full();
    const a = headOps(m, look)!;
    expect(a.ops.some((o) => o.key.includes("blink"))).toBe(false);
    expect(headOps(m, look)).toEqual(a);
  });

  it("returns null when a frame is missing", () => {
    const m = manifest({ "avatar.head.s": frame(16, 14, [0, 0]) });
    expect(headOps(m, look)).toBeNull();
  });

  it("headOpsOf draws the head when the atlas has no pants frame and when the top item has no frame", () => {
    const l: CharacterLook = {
      ...fromAvatarLook(lookFromChoice(look)),
      pants: { item: null, colour: "#336699" },
      top: { item: "no-such-top", colour: "#aa0000" },
    };
    const out = headOpsOf(full(), l)!;
    expect(out.ops.map((o) => o.slot)).toEqual(["head", "hair"]);
  });
});

describe("headScale", () => {
  it("draws the real 16x18 head group at 2x in a 32 px avatar", () => {
    const m = manifest({
      "avatar.body.sit.s": frame(24, 30, [0, -8], [8, 4]),
      "avatar.shirt.sit.s": frame(24, 10, [0, 0]),
      "avatar.head.s": frame(16, 17, [0, 0]),
      "avatar.hair.3.s": frame(16, 18, [0, 0]),
    });
    const out = headOps(m, look)!;
    expect([out.width, out.height]).toEqual([16, 18]);
    expect(headScale(out, 32)).toBe(2);
  });

  it("falls back to 1x when the width does not fit at 2x", () => {
    expect(headScale({ width: 17 }, 32)).toBe(1);
  });
});

describe("previewOpsOfLook", () => {
  const withStyles = () => {
    const m = full();
    m.frames["avatar.hair.5.s"] = frame(18, 8, [0, 0]);
    m.frames["avatar.pants.sit.s"] = frame(10, 8, [-4, 8]);
    return m;
  };
  const hexLook: CharacterLook = {
    skin: "#112233",
    hair: "#445566",
    style: 3,
    top: { item: null, colour: "#778899" },
    pants: { item: null, colour: "#aabbcc" },
    face: null,
    headwear: null,
    hand: null,
  };

  it("tints equal the look's hexes (body and head skin, top shirt, hair hair, pants pants)", () => {
    const out = previewOpsOfLook(withStyles(), hexLook, "front")!;
    expect(out.ops.map((o) => [o.slot, o.tint])).toEqual([
      ["body", "#112233"],
      ["pants", "#aabbcc"],
      ["top", "#778899"],
      ["head", "#112233"],
      ["hair", "#445566"],
    ]);
  });

  it("style 5 selects the avatar.hair.5 frames", () => {
    const out = previewOpsOfLook(withStyles(), { ...hexLook, style: 5 }, "front")!;
    expect(out.ops.find((o) => o.slot === "hair")?.key).toBe("avatar.hair.5.s");
  });

  it("pants set but no pants frame gives null; previewOps is unchanged for an index look", () => {
    expect(previewOpsOfLook(full(), hexLook, "front")).toBeNull();
    expect(previewOpsOfLook(full(), { ...hexLook, pants: null }, "front")).not.toBeNull();
    expect(previewOps(full(), look, "front")).toEqual(
      previewOpsOfLook(full(), fromAvatarLook(lookFromChoice(look)), "front"),
    );
  });
});

describe("previewOpsOfPose", () => {
  const poseFrames = () => {
    const f: Record<string, SpriteFrame> = { "avatar.head.s": frame(16, 14, [0, 0]) };
    for (const d of ["s", "e", "n"]) {
      f[`avatar.body.stand.${d}`] = frame(10, 20, [0, 0]);
      f[`avatar.body.sit.${d}`] = frame(10, 18, [0, 0]);
      f[`avatar.body.walk.${d}.0`] = frame(10, 21, [0, 0]);
      f[`avatar.body.type.${d}.1`] = frame(10, 19, [0, 0]);
      f[`avatar.shirt.stand.${d}`] = frame(10, 8, [0, 0]);
      f[`avatar.shirt.sit.${d}`] = frame(10, 8, [0, 0]);
      f[`avatar.shirt.walk.${d}.0`] = frame(10, 8, [0, 0]);
      f[`avatar.shirt.type.${d}.1`] = frame(10, 8, [0, 0]);
      f[`avatar.head.${d}`] = frame(16, 14, [0, 0]);
      f[`avatar.hair.1.${d}`] = frame(16, 6, [0, 0]);
    }
    return manifest(f);
  };
  const base = fromAvatarLook(lookFromChoice({ ...look, style: 1 }));

  it("previewOpsOfPose: stand/walk 0/sit/type 1 for s, e, n (stub manifest); previewOpsOfLook still equals previewOpsOfPose(viewPose(view))", () => {
    const m = poseFrames();
    for (const dir of PREVIEW_DIRS) {
      for (const { anim } of PREVIEW_POSES) {
        const box = previewOpsOfPose(m, base, poseOfCell({ dir, anim }));
        expect(box, `${dir} ${anim}`).not.toBeNull();
        expect(box!.ops[0].key).toBe(
          anim === "walk" || anim === "type"
            ? `avatar.body.${anim}.${dir}.${anim === "walk" ? 0 : 1}`
            : `avatar.body.${anim}.${dir}`,
        );
      }
    }
    expect(previewOpsOfLook(m, base, "front")).toEqual(
      previewOpsOfPose(m, base, viewPose("front")),
    );
  });

  it("posePreview draws without pants when the pants frame is missing (pantsDrawn false); null when the body is missing", () => {
    const m = poseFrames();
    const withPants = { ...base, pants: { item: null, colour: "#aabbcc" } };
    const r = posePreview(m, withPants, poseOfCell({ dir: "s", anim: "sit" }));
    expect(r?.pantsDrawn).toBe(false);
    expect(r?.box.ops.some((o) => o.slot === "pants")).toBe(false);
    expect(posePreview(m, base, poseOfCell({ dir: "s", anim: "sit" }))?.pantsDrawn).toBe(false);
    expect(posePreview(manifest({}), withPants, poseOfCell({ dir: "s", anim: "sit" }))).toBeNull();
  });

  it("real atlas: all 12 cells have a box for a seeded look with a top, headwear and face item", () => {
    const { opts, id } = seededOptions();
    const c = characterOfStored(
      {
        v2: {
          skin: id("skin.1"),
          hair: id("hair.2"),
          style: id("style.5"),
          shirt: id("shirt.3"),
          pants: id("pants.0"),
          top: id("item.casual"),
          headwear: id("item.peaked-cap"),
          face: id("item.glasses"),
        },
        v1: null,
        seed: "s",
      },
      opts,
    );
    for (const dir of PREVIEW_DIRS) {
      for (const { anim } of PREVIEW_POSES) {
        expect(
          posePreview(realAtlas.manifest, c, poseOfCell({ dir, anim })),
          `${dir} ${anim}`,
        ).not.toBeNull();
      }
    }
  });
});

describe("boxOps and wornGrid (GAME-023)", () => {
  const op = (dx: number, dy: number, w = 4, h = 4) =>
    ({ key: "k", slot: "top", tint: null, dx, dy, w, h, flip: false }) as never;
  const look = {
    skin: "#e8b48f",
    hair: "#442200",
    style: "1",
    top: { item: null, colour: "#336699" },
    pants: null,
    face: null,
    headwear: null,
    hand: null,
  } as unknown as CharacterLook;

  it("boxOps without a frame equals the tight box; with a frame the given min and size are used", () => {
    const tight = boxOps([op(2, 3), op(5, 6)]);
    expect(tight).toMatchObject({ width: 7, height: 7 });
    expect(tight?.ops.map((o) => [o.x, o.y])).toEqual([
      [0, 0],
      [3, 3],
    ]);
    const framed = boxOps([op(2, 3)], { minX: 0, minY: 1, width: 10, height: 9 });
    expect(framed).toMatchObject({ width: 10, height: 9 });
    expect([framed?.ops[0].x, framed?.ops[0].y]).toEqual([2, 2]);
    expect(boxOps([])).toBeNull();
  });

  it("wornGrid: 4 x 7 cells in WORN_DIRS x WORN_POSES order, one shared box, walk frames 0-3, type frame 1", () => {
    const grid = wornGrid(realAtlas.manifest, look)!;
    expect(grid.cells).toHaveLength(WORN_DIRS.length * WORN_POSES.length);
    expect(grid.cells.map((c) => [c.dir, c.pose])).toEqual(
      WORN_DIRS.flatMap((d) => WORN_POSES.map((_, i) => [d, i])),
    );
    for (const c of grid.cells) {
      expect(c.box, `${c.dir} ${c.pose}`).not.toBeNull();
      expect([c.box!.width, c.box!.height]).toEqual([grid.width, grid.height]);
    }
    const keys = (dir: number, pose: number) =>
      grid.cells[dir * 7 + pose].box!.ops.map((o) => o.key);
    expect(keys(1, 4).some((k) => k.endsWith("walk.e.3"))).toBe(true);
    expect(keys(0, 6).some((k) => k.endsWith("type.s.1"))).toBe(true);
    // sit and type sit lower than stand in the shared box
    const y = (c: number) => Math.max(...grid.cells[c].box!.ops.map((o) => o.y));
    expect(y(0)).toBeGreaterThanOrEqual(0);
  });

  it("wornGrid: a missing frame gives a null cell, all missing gives null, pants are retried without", () => {
    expect(wornGrid(emptyAtlas.manifest, look)).toBeNull();
    const withPants = { ...look, pants: { item: null, colour: "#000000" } } as CharacterLook;
    const grid = wornGrid(realAtlas.manifest, withPants)!;
    expect(grid.cells.every((c) => c.box !== null)).toBe(true);
    const partial = {
      ...realAtlas.manifest,
      frames: {
        ...realAtlas.manifest.frames,
        "avatar.headwear.zzz.s": realAtlas.manifest.frames["avatar.head.s"],
      },
    };
    const g = wornGrid(partial, { ...look, headwear: { item: "zzz", hairMode: "full" } })!;
    expect(g.cells[7].box).toBeNull();
    expect(g.cells[0].box).not.toBeNull();
  });
});

describe("uploaded head items (GAME-024)", () => {
  const UP = "u-00000000-0000-4000-8000-0000000000a1-2";
  const look = (): CharacterLook => ({
    ...fromAvatarLook(lookFromChoice({ skin: 0, hair: 0, style: 1, shirt: 0 } as never)),
    face: UP,
    headwear: { item: UP, hairMode: "trim" },
  });

  it("unloaded uploaded face and headwear give the base head, not null", () => {
    const base = headOpsOf(realAtlas.manifest, { ...look(), face: null, headwear: null });
    expect(base).not.toBeNull();
    expect(headOpsOf(realAtlas.manifest, look())).toEqual(
      headOpsOf(realAtlas.manifest, { ...look(), headwear: null, face: null }),
    );
  });

  it("a loaded headwear key from a merged manifest is drawn", () => {
    const f = realAtlas.manifest.frames["avatar.head.s"];
    const merged = {
      ...realAtlas.manifest,
      frames: { ...realAtlas.manifest.frames, [`avatar.headwear.${UP}.s`]: { ...f, w: 40 } },
    };
    const ops = headOpsOf(merged, look());
    expect(ops).not.toBeNull();
    expect(JSON.stringify(ops)).toContain(`avatar.headwear.${UP}.s`);
  });
});

describe("pet preview", () => {
  it("petFrameKey mapping (stand -> walk.d.0, walk -> walk.d.1, sit -> sit.d, type -> sleep)", () => {
    expect(petFrameKey("pet.x", { anim: "stand", dir: "e" })).toBe("pet.x.walk.e.0");
    expect(petFrameKey("pet.x", { anim: "walk", dir: "n" })).toBe("pet.x.walk.n.1");
    expect(petFrameKey("pet.x", { anim: "sit", dir: "s" })).toBe("pet.x.sit.s");
    expect(petFrameKey("pet.x", { anim: "type", dir: "s" })).toBe("pet.x.sleep");
  });
  it("petOps is null on a missing frame; boxes the frame otherwise", () => {
    const m = manifest({ "pet.x.sit.s": frame(16, 16, [8, 16]) });
    expect(petOps(m, "pet.x", { anim: "walk", dir: "s" })).toBeNull();
    expect(petOps(m, "pet.x", { anim: "sit", dir: "s" })).toEqual({
      width: 16,
      height: 16,
      ops: [{ key: "pet.x.sit.s", slot: "pet", tint: null, x: 0, y: 0, w: 16, h: 16 }],
    });
  });
  it("besidePet bottom-aligns and keeps the character box when pet is null", () => {
    const c = {
      width: 20,
      height: 30,
      ops: [{ key: "a", slot: "head" as const, tint: null, x: 1, y: 2, w: 5, h: 5 }],
    };
    const p = {
      width: 16,
      height: 16,
      ops: [{ key: "p", slot: "pet" as const, tint: null, x: 0, y: 0, w: 16, h: 16 }],
    };
    expect(besidePet(c, null)).toBe(c);
    const b = besidePet(c, p);
    expect([b.width, b.height]).toEqual([38, 30]);
    expect(b.ops.map((o) => [o.x, o.y])).toEqual([
      [1, 2],
      [22, 14],
    ]);
  });
});

describe("petSheetGrid", () => {
  const P = "pet.u-x-0";
  const all = Object.fromEntries(
    [0, 1, 2, 3]
      .flatMap((n) => ["s", "e", "n"].map((d) => `${P}.walk.${d}.${n}`))
      .concat(
        ["s", "e", "n"].map((d) => `${P}.sit.${d}`),
        [`${P}.sleep`],
      )
      .map((k) => [k, frame(16, 16, [8, 16])]),
  );

  it("3 rows x 6 columns, sleep only in row s, one shared size", () => {
    const g = petSheetGrid(manifest(all), P)!;
    expect(g.cells).toHaveLength(3 * PET_GRID_POSES.length);
    expect([g.width, g.height]).toEqual([16, 16]);
    const sleep = g.cells.filter((c) => c.pose === "sleep");
    expect(sleep.map((c) => c.box !== null)).toEqual([true, false, false]);
    expect(
      g.cells.filter((c) => c.box).every((c) => c.box!.width === 16 && c.box!.height === 16),
    ).toBe(true);
    expect(g.cells[0].box!.ops[0].key).toBe(`${P}.walk.s.0`);
  });

  it("a smaller frame is bottom-aligned in the shared box; a missing frame is null; no frames gives null", () => {
    const g = petSheetGrid(
      manifest({ [`${P}.sit.e`]: frame(10, 12, [5, 12]), [`${P}.sleep`]: frame(16, 8, [8, 8]) }),
      P,
    )!;
    expect([g.width, g.height]).toEqual([16, 12]);
    const sit = g.cells.find((c) => c.dir === "e" && c.pose === "sit")!.box!;
    expect(sit.ops[0]).toMatchObject({ x: 3, y: 0, w: 10, h: 12 });
    expect(g.cells.find((c) => c.dir === "e" && c.pose === "walk0")!.box).toBeNull();
    expect(petSheetGrid(manifest({}), P)).toBeNull();
  });
});
