import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveCharacter, type CharacterLook } from "./character";
import type { SpriteManifest } from "./types";
import { PET_SHEET_ANCHOR, wardrobeTemplate } from "./wardrobe-template";
import { presentCells, sheetFrames } from "./wardrobe-sheet-frames";

const base = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;
const K = "avatar.top.u-x";
const cell = (slot: "top" | "headwear", suffix: string) =>
  wardrobeTemplate(slot).cells.find((c) => c.suffix === suffix)!.rect;

describe("presentCells", () => {
  it("one opaque pixel marks its cell; a transparent cell and gutter pixels do not count", () => {
    const t = wardrobeTemplate("top");
    const data = new Uint8Array(t.width * t.height * 4);
    const set = (x: number, y: number) => (data[(y * t.width + x) * 4 + 3] = 255);
    const [rx, ry] = cell("top", "walk.e.2");
    set(rx + 31, ry + 31);
    set(0, 0); // gutter
    const got = presentCells("top", { width: t.width, height: t.height, data });
    expect([...got]).toEqual(["walk.e.2"]);
  });
});

describe("sheetFrames", () => {
  const all = (slot: "top" | "headwear") =>
    new Set(wardrobeTemplate(slot).cells.map((c) => c.suffix));

  it("top: whole cell at the template rect, anchor copied from the base body frame", () => {
    const f = sheetFrames("top", K, base, all("top"));
    expect(Object.keys(f)).toHaveLength(28);
    const [rx, ry] = cell("top", "sit.s");
    expect(f[`${K}.sit.s`]).toMatchObject({ x: rx, y: ry, w: 32, h: 32, anchor: [0, -8] });
    expect(f[`${K}.stand.s`].anchor).toEqual([0, 0]);
    expect(f[`${K}.type.s.1`].anchor).toEqual(base.frames["avatar.body.type.s.1"].anchor);
    expect(f[`${K}.stand.s`].anchor).not.toBe(base.frames["avatar.body.stand.s"].anchor);
  });

  it("outfit uses the same rects; a missing base body frame gives anchor [0, 0]", () => {
    const empty = { tile: 32, frames: {}, layers: [] } as unknown as SpriteManifest;
    const f = sheetFrames("outfit", K, empty, new Set(["stand.s"]));
    expect(f[`${K}.stand.s`]).toMatchObject({ w: 32, h: 32, anchor: [0, 0] });
  });

  it("headwear: head crop from the base anchor, omitted w; face with w gives 4 frames", () => {
    const f = sheetFrames("headwear", "avatar.headwear.u-x", base, new Set(["s", "e", "n"]));
    expect(Object.keys(f)).toHaveLength(3);
    const [rx, ry] = cell("headwear", "e");
    expect(f["avatar.headwear.u-x.e"]).toMatchObject({
      x: rx + 8,
      y: ry + 1,
      w: 24,
      h: 31,
      anchor: [8, 1],
    });
    const face = sheetFrames("face", "avatar.face.u-x", base, new Set(["s", "e", "n", "w"]));
    expect(Object.keys(face)).toHaveLength(4);
  });

  it("resolve integration: stand w headwear flips e; walk.e.2 and type frame 1 resolve to the item keys", () => {
    const frames = {
      ...sheetFrames("headwear", "avatar.headwear.u-h", base, new Set(["s", "e", "n"])),
      ...sheetFrames("top", K, base, all("top")),
    };
    const m = { ...base, frames: { ...base.frames, ...frames } };
    const look: CharacterLook = {
      skin: "#e8b48f",
      hair: "#442200",
      style: "1",
      top: { item: "u-x", colour: "#ffffff" },
      pants: null,
      face: null,
      headwear: { item: "u-h", hairMode: "full" },
      hand: null,
    } as unknown as CharacterLook;
    const w = resolveCharacter(look, { anim: "stand", dir: "w", frame: 0 }, m);
    const cap = w.ops.find((o) => o.slot === "headwear")!;
    expect(cap.key).toBe("avatar.headwear.u-h.e");
    expect(cap.flip).toBe(true);
    const walk = resolveCharacter(look, { anim: "walk", dir: "e", frame: 2 }, m);
    expect(walk.ops.find((o) => o.slot === "top")!.key).toBe(`${K}.walk.e.2`);
    const type = resolveCharacter(look, { anim: "type", dir: "s", frame: 1 }, m);
    expect(type.ops.find((o) => o.slot === "top")!.key).toBe(`${K}.type.s.1`);
  });
});

describe("sheetFrames pet", () => {
  const all = new Set(wardrobeTemplate("pet").cells.map((c) => c.suffix));

  it("16 x 16 frames keyed <prefix>.<suffix> with anchor [8,16]; absent cells omitted", () => {
    const P = "pet.u-x-1";
    const f = sheetFrames("pet", P, base, all);
    expect(Object.keys(f)).toHaveLength(16);
    const sit = wardrobeTemplate("pet").cells.find((c) => c.suffix === "sit.s")!.rect;
    expect(f[`${P}.sit.s`]).toMatchObject({ x: sit[0], y: sit[1], w: 16, h: 16, anchor: [8, 16] });
    const some = sheetFrames("pet", P, base, new Set(["sleep"]));
    expect(Object.keys(some)).toEqual([`${P}.sleep`]);
  });

  it("PET_SHEET_ANCHOR equals the anchor of every builtin pet.* frame in public/sprites/office.json", () => {
    const pets = Object.entries(base.frames).filter(
      // The human pets (32 x 48) and the critters (32 x 32) have their own cells (GAME-047, GAME-049, GAME-052, GAME-054, GAME-055, D223 amendment); the upload template stays 16 x 16.
      ([k]) =>
        k.startsWith("pet.") &&
        k !== "pet.shadow" &&
        !/^pet\.(chibi_boy|coat_boy|chibi_girl|dress_girl|suit_boy|dino|bell_cat|bear_kid|kungfu_kid|detective_kid|magician)\./.test(
          k,
        ),
    );
    expect(pets.length).toBeGreaterThan(0);
    for (const [k, fr] of pets) expect(fr.anchor, k).toEqual(PET_SHEET_ANCHOR);
  });
});
