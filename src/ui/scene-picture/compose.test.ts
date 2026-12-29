import { afterEach, describe, expect, it, vi } from "vitest";
import type { SceneCast } from "../roomlayout/useSceneCast";
import { makePictures, paintArt, type ComposeEnv } from "./compose";
import { fakeCanvas, type FakeCanvas } from "./fake-canvas";

const image = {} as HTMLImageElement;
const frame = { x: 0, y: 0, w: 96, h: 128, anchor: [0, 0] };
const op = { type: "frame" as const, key: "scene", tint: null, x: 96, y: 32, w: 96, h: 128 };
const cast = {
  place: "a",
  atlas: { manifest: { frames: { scene: frame } }, image },
  scene: { ops: [{ ...op, layer: "furniture" }], bounds: { x: 0, y: 0, w: 320, h: 256 } },
  people: [{ id: "p", kind: "character", baseY: 160, ops: [op], alpha: 1 }],
  members: [
    { x: 112, name: "Trần Đức Anh" },
    { x: 176, name: "Lê Nguyễn Khánh Huyền" },
  ],
  itemName: "Góc Tết",
} as unknown as SceneCast;

function env(blob?: Blob | null | Error) {
  const canvases: FakeCanvas[] = [];
  const e: ComposeEnv = {
    createCanvas: () => {
      const c = fakeCanvas(blob);
      canvases.push(c);
      return c;
    },
    fontFamily: () => "sans-serif",
    loadFont: () => Promise.resolve(),
  };
  const drawn = () => canvases.flatMap((c) => c.calls).filter(([n, a]) => n === "drawImage");
  return { e, canvases, drawn };
}

afterEach(() => vi.useRealTimers());

describe("paintArt", () => {
  it("has painted the art when it returns", () => {
    const { e, drawn } = env();
    const art = paintArt(cast, e)!;
    expect(drawn().filter(([, a]) => a[0] === image)).toHaveLength(2);
    expect(art.layout.scale).toBe(8);
    expect([art.canvas.width, art.canvas.height]).toEqual([112 * 8, 136 * 8]);
    // Two layers put on the art canvas.
    expect((art.canvas as FakeCanvas).calls.filter(([n]) => n === "drawImage")).toHaveLength(2);
  });

  it("is null without a scene or a 2D context", () => {
    expect(paintArt({ ...cast, scene: { ...cast.scene, ops: [] } }, env().e)).toBeNull();
    const none = { ...env().e, createCanvas: () => ({ getContext: () => null }) };
    expect(paintArt(cast, none as unknown as ComposeEnv)).toBeNull();
  });
});

describe("makePictures", () => {
  it("draws names on only in the second picture, from the same art", async () => {
    const { e, canvases, drawn } = env();
    const art = paintArt(cast, e)!;
    const painted = drawn().filter(([, a]) => a[0] === image).length;
    expect(await makePictures(art, "29 Dec 2026", e)).not.toBeNull();
    expect(drawn().filter(([, a]) => a[0] === image)).toHaveLength(painted);
    const [off, on] = canvases.slice(-2);
    expect(off.texts).toEqual(["Góc Tết", "29 Dec 2026"]);
    expect(on.texts.slice(0, -2).join(" ")).toBe("Trần Đức Anh Lê Nguyễn Khánh Huyền");
    expect([off.width, off.height, on.height]).toEqual([1024, 1408, 1520]);
  });

  it.each([
    ["a null blob", null],
    ["a throwing toBlob", new Error("SecurityError")],
  ])("is null for %s", async (_, blob) => {
    const { e } = env(blob);
    expect(await makePictures(paintArt(cast, e)!, "d", e)).toBeNull();
  });

  it("goes on with the system font when the app font fails or never answers, leaving no timer", async () => {
    const { e } = env();
    const art = paintArt(cast, e)!;
    const failing = { ...e, loadFont: () => Promise.reject(new Error("offline")) };
    expect(await makePictures(art, "d", failing)).not.toBeNull();
    vi.useFakeTimers();
    const hanging = { ...e, loadFont: () => new Promise<never>(() => {}) };
    const made = makePictures(art, "d", hanging);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await made).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
