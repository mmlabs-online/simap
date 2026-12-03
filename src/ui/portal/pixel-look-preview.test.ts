import { describe, expect, it } from "vitest";
import { HAIR_RAMP, SHIRT_RAMP, SKIN_RAMP } from "@/lib/sprites/avatar";
import { fromAvatarLook, type CharacterLook } from "@/lib/sprites/character";
import { lookFromChoice } from "@/lib/sprites/pixel-look";
import type { SpriteFrame, SpriteManifest } from "@/lib/sprites/types";
import { headOps, headOpsOf, previewOps } from "./pixel-look-preview";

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
});
