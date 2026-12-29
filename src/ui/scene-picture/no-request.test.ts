// PRE-17: taking a picture makes no request. A run with every way out closed, and a text scan of the feature's files.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SceneCast } from "../roomlayout/useSceneCast";
import { copyImage } from "./clipboard";
import { makePictures, paintArt, type ComposeEnv } from "./compose";
import { fakeCanvas } from "./fake-canvas";
import { downloadPicture } from "./useScenePicture";

const WAYS_OUT = /\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|apiFetch|useApiFetch)\b/;
const ROOT = process.cwd();
const files = [
  ...["src/lib/scene-picture", "src/ui/scene-picture"].flatMap((d) =>
    readdirSync(join(ROOT, d)).map((f) => join(ROOT, d, f)),
  ),
  join(ROOT, "src/ui/roomlayout/useSceneCast.ts"),
  join(ROOT, "src/ui/copy/scene-picture.ts"),
].filter((f) => !f.includes(".test."));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("no request for a picture", () => {
  it("no file of the feature names a way out", () => {
    expect(files.length).toBeGreaterThan(8);
    expect(WAYS_OUT.test('await fetch("/api/x")')).toBe(true);
    expect(files.filter((f) => WAYS_OUT.test(readFileSync(f, "utf8")))).toEqual([]);
  });

  it("composes, saves and copies with every way out throwing", async () => {
    const out = vi.fn(() => {
      throw new Error("request");
    });
    vi.useFakeTimers();
    vi.stubGlobal("fetch", out);
    vi.stubGlobal("XMLHttpRequest", out);
    vi.stubGlobal("navigator", { sendBeacon: out });
    const click = vi.fn();
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("document", {
      createElement: () => ({ click, remove: () => {} }),
      body: { appendChild: () => {} },
    });
    const env: ComposeEnv = {
      createCanvas: () => fakeCanvas(),
      fontFamily: () => "sans-serif",
      loadFont: () => Promise.resolve(),
    };
    const op = { type: "frame", key: "x", tint: null, x: 0, y: 0, w: 96, h: 128 };
    const art = paintArt(
      {
        atlas: { manifest: { frames: {} }, image: {} },
        scene: { ops: [op], bounds: op },
        people: [],
        members: [{ x: 16, name: "Anh" }],
        itemName: "Góc Tết",
      } as unknown as SceneCast,
      env,
    )!;
    const blobs = (await makePictures(art, "29 Dec 2026", env))!;
    const date = { label: "29 Dec 2026", iso: "2026-12-29" };
    const urls = { off: "blob:a", on: "blob:b" };
    downloadPicture({ blobs, urls, itemName: "Góc Tết", names: [], date }, false);
    expect(click).toHaveBeenCalledTimes(1);
    class Item {}
    const write = vi.fn(() => Promise.resolve());
    expect(
      await copyImage(blobs.off, {
        ClipboardItem: Item as never,
        navigator: { clipboard: { write } },
      }),
    ).toBe("ok");
    vi.runAllTimers();
    expect(out).not.toHaveBeenCalled();
  });
});
