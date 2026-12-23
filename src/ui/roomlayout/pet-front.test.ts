import { describe, expect, it, vi } from "vitest";
import type { SpriteManifest } from "@/lib/sprites/types";
import type { Atlas } from "./loadAtlas";
import { petFront } from "./pet-front";

const frame = { x: 0, y: 0, w: 2, h: 1, anchor: [0, 0] };
const atlasOf = (image: object) =>
  ({
    manifest: { frames: { "pet.a": frame } } as unknown as SpriteManifest,
    image: image as CanvasImageSource,
  }) as Atlas;

/** A canvas whose pixels are opaque in the left of its two columns. */
function fakeCanvas(getImageData: () => unknown) {
  const read = vi.fn(getImageData);
  const make = () =>
    ({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: () => {}, getImageData: read }),
    }) as unknown as HTMLCanvasElement;
  return { read, make };
}
const pixels = () => ({ data: [0, 0, 0, 255, 0, 0, 0, 0] });

describe("petFront", () => {
  it("reads a frame once per image and key; another image is read again", () => {
    const { read, make } = fakeCanvas(pixels);
    const atlas = atlasOf({});
    expect(petFront(atlas, "pet.a", make)).toEqual([0]);
    expect(petFront(atlas, "pet.a", make)).toEqual([0]);
    expect(read).toHaveBeenCalledTimes(1);
    petFront(atlasOf({}), "pet.a", make);
    expect(read).toHaveBeenCalledTimes(2);
    expect(petFront(atlas, "pet.gone", make)).toBeNull();
  });

  it("null, and not tried again, when the pixels cannot be read", () => {
    const tainted = fakeCanvas(() => {
      throw new Error("tainted");
    });
    const atlas = atlasOf({});
    expect(petFront(atlas, "pet.a", tainted.make)).toBeNull();
    expect(petFront(atlas, "pet.a", tainted.make)).toBeNull();
    expect(tainted.read).toHaveBeenCalledTimes(1);
    const none = vi.fn(() => ({ getContext: () => null }) as unknown as HTMLCanvasElement);
    const other = atlasOf({});
    expect(petFront(other, "pet.a", none)).toBeNull();
    expect(petFront(other, "pet.a", none)).toBeNull();
    expect(none).toHaveBeenCalledTimes(1);
  });
});
