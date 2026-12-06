import { describe, expect, it } from "vitest";
import type { SpriteManifest } from "@/lib/sprites/types";
import type { Atlas } from "../roomlayout/loadAtlas";
import { readItemSheet, requestItemSheet } from "./useItemSheet";
import { item } from "./test-wardrobe";

const atlas = {
  manifest: { tile: 32, frames: {}, layers: [] } as SpriteManifest,
  image: {} as HTMLImageElement,
} as Atlas;

function fakeStore(entry: unknown = null) {
  const wanted: unknown[][] = [];
  return {
    wanted,
    want: (e: readonly unknown[]) => void wanted.push([...e]),
    get: () => entry as never,
  };
}
const uploaded = item("face", 0, { id: "id-1", builtinKey: null });

describe("useItemSheet", () => {
  it("requests only the selected uploaded item", () => {
    const s = fakeStore();
    requestItemSheet(s, uploaded, new Map());
    expect(s.wanted).toEqual([[{ id: "id-1", version: 0, slot: "face" }]]);
  });

  it("a builtin item requests nothing; none requests nothing", () => {
    const s = fakeStore();
    requestItemSheet(s, item("face", 0), new Map());
    requestItemSheet(s, null, new Map());
    expect(s.wanted).toEqual([]);
    expect(readItemSheet(s, atlas, item("face", 0), new Map())).toEqual({
      status: null,
      layer: null,
    });
  });

  it("a bumped generation requests the new version", () => {
    const s = fakeStore();
    requestItemSheet(s, uploaded, new Map([["id-1", 2]]));
    expect(s.wanted).toEqual([[{ id: "id-1", version: 2, slot: "face" }]]);
  });

  it("layer only when ready", () => {
    expect(readItemSheet(fakeStore("loading"), atlas, uploaded, new Map())).toEqual({
      status: "loading",
      layer: null,
    });
    expect(readItemSheet(null, atlas, uploaded, new Map()).status).toBe("loading");
    expect(readItemSheet(fakeStore("failed"), atlas, uploaded, new Map())).toEqual({
      status: "failed",
      layer: null,
    });
    const ready = readItemSheet(
      fakeStore({ image: {}, present: new Set(["s"]) }),
      atlas,
      uploaded,
      new Map([["id-1", 3]]),
    );
    expect(ready.status).toBe("ready");
    expect(Object.keys(ready.layer!.frames)).toEqual(["avatar.face.u-id-1-3.s"]);
  });
});
