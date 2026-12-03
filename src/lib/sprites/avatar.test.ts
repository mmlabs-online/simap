import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { SpriteManifest } from "./types";
import {
  HAIR_RAMP,
  SHIRT_RAMP,
  SKIN_RAMP,
  avatarFor,
  avatarFrames,
  avatarView,
  avatarWalkFrames,
  fnv1a,
  walkDir,
} from "./avatar";

const manifest: SpriteManifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
);
const keyTint = (ops: { key: string; tint: string | null }[]) =>
  ops.map(({ key, tint }) => ({ key, tint }));

describe("fnv1a", () => {
  it("known FNV-1a vectors", () => {
    expect(fnv1a("")).toBe(0x811c9dc5);
    expect(fnv1a("a")).toBe(0xe40c292c);
    expect(fnv1a("foobar")).toBe(0xbf9cf968);
  });

  it("hashes UTF-8: Vietnamese diacritics work, NFC and NFD differ only as raw input", () => {
    const nfc = "Nguyễn Thị Ánh".normalize("NFC");
    const nfd = nfc.normalize("NFD");
    expect(nfc).not.toBe(nfd);
    expect(fnv1a(nfc)).not.toBe(fnv1a(nfd));
    expect(fnv1a(nfc)).toBe(fnv1a("Nguyễn Thị Ánh".normalize("NFC")));
    // "é" is the two UTF-8 bytes c3 a9.
    let h = 0x811c9dc5;
    for (const b of [0xc3, 0xa9]) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    expect(fnv1a("é")).toBe(h);
  });
});

describe("avatarFor", () => {
  it("is stable", () => {
    expect(avatarFor("sub-123")).toEqual(avatarFor("sub-123"));
  });

  it("ramps are salted", () => {
    const sub = "sub-123";
    const hashes = [":skin", ":hair", ":shirt", ":style"].map((s) => fnv1a(sub + s));
    expect(new Set(hashes).size).toBe(4);
  });

  it("picks colours from the style guide ramps and a hair style of 1 to 3", () => {
    for (const sub of ["a", "b", "c", "Nguyễn", "x".repeat(50)]) {
      const look = avatarFor(sub);
      expect(SKIN_RAMP).toContain(look.skin);
      expect(HAIR_RAMP).toContain(look.hair);
      expect(SHIRT_RAMP).toContain(look.shirt);
      expect([1, 2, 3]).toContain(look.style);
    }
  });

  it("empty sub returns valid ramp colours", () => {
    const look = avatarFor("");
    expect(SKIN_RAMP).toContain(look.skin);
    expect(HAIR_RAMP).toContain(look.hair);
    expect(SHIRT_RAMP).toContain(look.shirt);
  });
});

describe("avatar frames", () => {
  it("view is back on a .n chair and front otherwise", () => {
    expect(avatarView("chair.office.n")).toBe("back");
    expect(avatarView("chair.office.s")).toBe("front");
    expect(avatarView("chair.office.e")).toBe("front");
  });

  it("paints body, shirt, hair in that order", () => {
    const look = { skin: "#1", hair: "#2", shirt: "#3", style: 2 as const };
    expect(keyTint(avatarFrames(look, "back", manifest))).toEqual([
      { key: "avatar.shadow", tint: null },
      { key: "avatar.body.sit.n", tint: "#1" },
      { key: "avatar.shirt.sit.n", tint: "#3" },
      { key: "avatar.head.n", tint: "#1" },
      { key: "avatar.hair.2.n", tint: "#2" },
    ]);
  });

  it("walkDir maps up/down/left/right to n/s/w/e", () => {
    const o = { x: 2, y: 2 };
    expect(walkDir(o, { x: 2, y: 1 })).toBe("n");
    expect(walkDir(o, { x: 2, y: 3 })).toBe("s");
    expect(walkDir(o, { x: 1, y: 2 })).toBe("w");
    expect(walkDir(o, { x: 3, y: 2 })).toBe("e");
    expect(walkDir(o, o)).toBe("s");
  });

  it("avatarWalkFrames paints body, shirt, hair with the look's tints and the pose's dir/step", () => {
    const look = { skin: "#1", hair: "#2", shirt: "#3", style: 3 as const };
    const frames = avatarWalkFrames(look, { dir: "e", step: 1 }, manifest);
    expect(keyTint(frames)).toEqual([
      { key: "avatar.shadow", tint: null },
      { key: "avatar.body.walk.e.1", tint: "#1" },
      { key: "avatar.shirt.walk.e.1", tint: "#3" },
      { key: "avatar.head.e", tint: "#1" },
      { key: "avatar.hair.3.e", tint: "#2" },
    ]);
    expect(frames.map((f) => f.tint)).toEqual(
      avatarFrames(look, "front", manifest).map((f) => f.tint),
    );
  });
});

describe("facingView", () => {
  it("n gives back, s/e/w give front", async () => {
    const { facingView } = await import("./avatar");
    expect(facingView("n")).toBe("back");
    for (const d of ["s", "e", "w"] as const) expect(facingView(d)).toBe("front");
  });
});
