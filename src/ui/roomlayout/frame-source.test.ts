import { describe, expect, it } from "vitest";
import type { SpriteFrame, SpriteManifest } from "@/lib/sprites/types";
import { frameSource, sheetLayer, withSheets } from "./frame-source";
import type { Atlas } from "./loadAtlas";

const fr = (x: number): SpriteFrame => ({
  x,
  y: 0,
  w: 32,
  h: 32,
  anchor: [0, 0],
  tiles: [1, 1],
  blocks: false,
});
const manifest = { tile: 32, frames: { a: fr(0) }, layers: [] } as unknown as SpriteManifest;
const office = {} as HTMLImageElement;
const sheet = {} as HTMLImageElement;
const base = (): Atlas => ({ manifest, image: office });

describe("frameSource", () => {
  it("no sources gives atlas.image; a mapped key gives its image; missing and inherited keys give null", () => {
    expect(frameSource(base(), "a")?.image).toBe(office);
    const atlas: Atlas = {
      manifest: { ...manifest, frames: { a: fr(0), b: fr(1) } },
      image: office,
      sources: new Map([["b", sheet]]),
    };
    expect(frameSource(atlas, "b")?.image).toBe(sheet);
    expect(frameSource(atlas, "a")?.image).toBe(office);
    expect(frameSource(atlas, "nope")).toBeNull();
    expect(frameSource(atlas, "toString")).toBeNull();
  });
});

describe("withSheets", () => {
  it("merges frames over the base, maps only sheet keys, returns the same atlas for no layers, mutates nothing", () => {
    const b = base();
    expect(withSheets(b, [])).toBe(b);
    const merged = withSheets(b, [{ frames: { c: fr(5) }, image: sheet }]);
    expect(Object.keys(merged.manifest.frames)).toEqual(["a", "c"]);
    expect(frameSource(merged, "a")?.image).toBe(office);
    expect(frameSource(merged, "c")?.image).toBe(sheet);
    expect([...merged.sources!.keys()]).toEqual(["c"]);
    expect(Object.keys(manifest.frames)).toEqual(["a"]);
    expect(b.sources).toBeUndefined();
  });
});

describe("sheetLayer", () => {
  it("keys use itemKeyPrefix", () => {
    const l = sheetLayer(manifest, { slot: "face", key: "u-x" }, new Set(["s"]), sheet);
    expect(Object.keys(l.frames)).toEqual(["avatar.face.u-x.s"]);
    expect(l.image).toBe(sheet);
    const t = sheetLayer(manifest, { slot: "outfit", key: "u-x" }, new Set(["stand.s"]), sheet);
    expect(Object.keys(t.frames)).toEqual(["avatar.top.u-x.stand.s"]);
  });
});
