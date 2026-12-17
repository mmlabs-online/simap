import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RoomLayout } from "@/lib/sprites/layout";
import { buildDrawList, type DrawList, type DrawOp } from "@/lib/sprites/placement";
import { canvasSize, screenRect } from "@/lib/sprites/zoom";
import type { SpriteManifest } from "@/lib/sprites/types";
import type { Atlas } from "./loadAtlas";
import {
  paintExport,
  paintRoom,
  paintWalkers,
  PULSE_FILL,
  smoothFor,
  TINT_CACHE_CAP,
  tintedFrame,
} from "./paint";
import { walkerOps } from "@/lib/sprites/walk";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

type Call = [string, ...unknown[]];

function fakeCanvas(log: Call[], withContext = true) {
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) =>
      name in target
        ? target[name]
        : (...args: unknown[]) => {
            log.push([name, ...args]);
          },
    set: (target, name: string, value) => {
      target[name] = value;
      log.push([`set ${name}`, value]);
      return true;
    },
  });
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => (withContext ? ctx : null),
  };
  return canvas as unknown as HTMLCanvasElement;
}

/** The whole-pixel dest box of a room rect: [left, top, width, height]. */
const dest = (
  r: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number },
  z: number,
) => {
  const d = screenRect(r, b, z);
  return [d.left, d.top, d.width, d.height];
};

const atlas = (): Atlas => ({ manifest, image: {} as HTMLImageElement });

const layout: RoomLayout = {
  w: 4,
  h: 3,
  floors: [],
  seats: [],
  fixtures: [{ id: "p", sprite: "plant.large", x: 1, y: 0, rotation: 0 }],
};

describe("paintRoom", () => {
  it("sets smoothing off after every resize", () => {
    const log: Call[] = [];
    const canvas = fakeCanvas(log);
    const list = buildDrawList(layout, {}, manifest);
    for (const zoom of [2, 3, 4]) {
      log.length = 0;
      expect(paintRoom(canvas, atlas(), list, zoom)).toBe(true);
      expect(log[0]).toEqual(["set imageSmoothingEnabled", false]);
    }
  });

  it("uses integer canvas size and offsets at every zoom", () => {
    const list = buildDrawList(layout, {}, manifest);
    for (const zoom of [2, 3, 4]) {
      const canvas = fakeCanvas([]);
      paintRoom(canvas, atlas(), list, zoom);
      expect(canvas.width).toBe(list.bounds.w * zoom);
      expect(canvas.height).toBe(list.bounds.h * zoom);
      expect(Number.isInteger(canvas.width) && Number.isInteger(canvas.height)).toBe(true);
    }
    expect(Number.isInteger(list.bounds.x) && Number.isInteger(list.bounds.y)).toBe(true);
  });

  it("draws in device space: no scale or translate, every dest is whole pixels equal to screenRect", () => {
    const log: Call[] = [];
    const list = buildDrawList(layout, {}, manifest);
    expect(list.bounds.y).toBeLessThan(0);
    paintRoom(fakeCanvas(log), atlas(), list, 1.3);
    expect(log.some((c) => c[0] === "scale" || c[0] === "translate")).toBe(false);
    const draws = log.filter((c) => c[0] === "drawImage");
    expect(draws.length).toBeGreaterThan(0);
    for (const c of draws) expect(c.slice(6, 10).every((n) => Number.isInteger(n))).toBe(true);
    const plant = list.ops.find((o) => o.type === "frame" && o.key.startsWith("plant"));
    if (plant && plant.type === "frame") {
      const f = manifest.frames[plant.key];
      expect(draws.map((c) => c.slice(6, 10))).toContainEqual(
        dest({ x: plant.x, y: plant.y, w: f.w, h: f.h }, list.bounds, 1.3),
      );
    }
  });

  it("paints at 1.1, 1.3 and 2.7: true, canvas size == canvasSize, smoothing off first", () => {
    const list = buildDrawList(layout, {}, manifest);
    for (const zoom of [1.1, 1.3, 2.7]) {
      const log: Call[] = [];
      const canvas = fakeCanvas(log);
      expect(paintRoom(canvas, atlas(), list, zoom)).toBe(true);
      const c = canvasSize(list.bounds, zoom);
      expect([canvas.width, canvas.height]).toEqual([c.w, c.h]);
      expect(log[0]).toEqual(["set imageSmoothingEnabled", false]);
    }
  });

  it("at zoom 3 issues the same dest pixels as (x - bx) * 3", () => {
    const list = buildDrawList(layout, {}, manifest);
    const op = { type: "shadow" as const, layer: "shadow" as const, x: 40, y: 8, w: 32, h: 16 };
    list.ops.push(op);
    const log: Call[] = [];
    paintRoom(fakeCanvas(log), atlas(), list, 3);
    expect(log).toContainEqual([
      "fillRect",
      (40 - list.bounds.x) * 3,
      (8 - list.bounds.y) * 3,
      96,
      48,
    ]);
  });

  it("refuses a canvas over the cap without resizing", () => {
    const big: RoomLayout = { ...layout, w: 64, h: 64 };
    const list = buildDrawList(big, {}, manifest);
    const canvas = fakeCanvas([]);
    expect(paintRoom(canvas, atlas(), list, 3)).toBe(false);
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });

  it("returns false when the canvas did not take the requested size", () => {
    const list = buildDrawList(layout, {}, manifest);
    const canvas = fakeCanvas([]);
    Object.defineProperty(canvas, "width", { get: () => 0, set: () => {} });
    expect(paintRoom(canvas, atlas(), list, 2)).toBe(false);
  });

  it("returns false without a 2D context", () => {
    const list = buildDrawList(layout, {}, manifest);
    expect(paintRoom(fakeCanvas([], false), atlas(), list, 2)).toBe(false);
  });
});

describe("paintRoom catalog images", () => {
  const IMG = { x: 10, y: 12, w: 24, h: 24 };
  const B = buildDrawList(layout, {}, manifest).bounds;
  const withImage = () => {
    const list = buildDrawList(layout, {}, manifest);
    list.ops.push({
      type: "image",
      layer: "furniture",
      src: "t1",
      version: 2,
      x: 10,
      y: 12,
      w: 24,
      h: 24,
    });
    return list;
  };

  it("draws the image 1:1 at the op position with smoothing off", () => {
    const log: Call[] = [];
    const src = {} as CanvasImageSource;
    const seen: unknown[] = [];
    const images = (id: string, v: number) => (seen.push([id, v]), src);
    expect(paintRoom(fakeCanvas(log), atlas(), withImage(), 2, undefined, images)).toBe(true);
    expect(log[0]).toEqual(["set imageSmoothingEnabled", false]);
    expect(log).toContainEqual(["drawImage", src, ...dest(IMG, B, 2)]);
    expect(seen).toEqual([["t1", 2]]);
  });

  it("a 100 px source draws at the op size with smoothing on for that op only", () => {
    const log: Call[] = [];
    const src = { naturalWidth: 100 } as unknown as CanvasImageSource;
    paintRoom(fakeCanvas(log), atlas(), withImage(), 2, undefined, () => src);
    const at = log.findIndex((c) => c[0] === "drawImage" && c[1] === src);
    expect(log[at]).toEqual(["drawImage", src, ...dest(IMG, B, 2)]);
    expect(log[at - 2]).toEqual(["set imageSmoothingEnabled", true]);
    expect(log[at - 1]).toEqual(["set imageSmoothingQuality", "high"]);
    expect(log[at + 1]).toEqual(["set imageSmoothingEnabled", false]);
  });

  it("a 24 px source keeps smoothing off", () => {
    const log: Call[] = [];
    const src = { naturalWidth: 24 } as unknown as CanvasImageSource;
    paintRoom(fakeCanvas(log), atlas(), withImage(), 2, undefined, () => src);
    expect(log).not.toContainEqual(["set imageSmoothingEnabled", true]);
    expect(log).toContainEqual(["drawImage", src, ...dest(IMG, B, 2)]);
  });

  it("smoothFor: naturalWidth, plain width, missing width", () => {
    const as = (o: object) => o as CanvasImageSource;
    expect(smoothFor(as({ naturalWidth: 25 }), 24)).toBe(true);
    expect(smoothFor(as({ naturalWidth: 24 }), 24)).toBe(false);
    expect(smoothFor(as({ width: 64 }), 24)).toBe(true);
    expect(smoothFor(as({}), 24)).toBe(false);
  });

  it("a null source skips the op without throwing", () => {
    const log: Call[] = [];
    expect(paintRoom(fakeCanvas(log), atlas(), withImage(), 2)).toBe(true);
    expect(log.some((c) => c[0] === "drawImage" && c[4] === 24)).toBe(false);
  });
});

describe("paintRoom item art", () => {
  const listWith = (op: DrawOp) => {
    const list = buildDrawList(layout, {}, manifest);
    list.ops.push(op);
    return list;
  };
  const rect = { x: 40, y: 8, w: 32, h: 64 };

  it("an item image draws once at its box 1:1 with smoothing off", () => {
    const log: Call[] = [];
    const src = { naturalWidth: 32 } as unknown as CanvasImageSource;
    const list = listWith({
      type: "image",
      layer: "furniture",
      src: "item:a|s",
      version: 1,
      ...rect,
    });
    paintRoom(fakeCanvas(log), atlas(), list, 2, undefined, () => src);
    expect(log.filter((c) => c[0] === "drawImage" && c[1] === src)).toEqual([
      ["drawImage", src, ...dest(rect, buildDrawList(layout, {}, manifest).bounds, 2)],
    ]);
    expect(log).not.toContainEqual(["set imageSmoothingEnabled", true]);
  });

  it("a placeholder paints fill, outline and hatch, and no image", () => {
    const log: Call[] = [];
    const list = listWith({ type: "placeholder", layer: "furniture", ...rect });
    expect(paintRoom(fakeCanvas(log), atlas(), list, 2)).toBe(true);
    const [l, t, w, h] = dest(rect, list.bounds, 2);
    expect(log).toContainEqual(["fillRect", l, t, w, h]);
    expect(log).toContainEqual(["set lineWidth", 2]);
    expect(log).toContainEqual(["strokeRect", l + 1, t + 1, w - 2, h - 2]);
    expect(log).toContainEqual(["lineTo", l + w, t]);
    expect(log.some((c) => c[0] === "drawImage" && c[6] === l && c[7] === t)).toBe(false);
  });

  it("the placeholder stroke is round(zoom) wide, at least 1", () => {
    for (const [zoom, lw] of [
      [3, 3],
      [1.3, 1],
    ]) {
      const log: Call[] = [];
      paintRoom(
        fakeCanvas(log),
        atlas(),
        listWith({ type: "placeholder", layer: "furniture", ...rect }),
        zoom,
      );
      expect(log).toContainEqual(["set lineWidth", lw]);
    }
  });

  it("a missing image source draws nothing and later ops still paint", () => {
    const log: Call[] = [];
    const list = listWith({
      type: "image",
      layer: "furniture",
      src: "item:a|s",
      version: 1,
      ...rect,
    });
    list.ops.push({ type: "placeholder", layer: "furniture", x: 0, y: 0, w: 32, h: 32 });
    expect(paintRoom(fakeCanvas(log), atlas(), list, 2)).toBe(true);
    const b = list.bounds;
    expect(log).toContainEqual(["fillRect", ...dest({ x: 0, y: 0, w: 32, h: 32 }, b, 2)]);
  });
});

describe("tintedFrame", () => {
  it("tint resets the composite to source-over and is cached per atlas", () => {
    const log: Call[] = [];
    const a = atlas();
    const make = () => fakeCanvas(log);
    const first = tintedFrame(a, "avatar.body.front", "#e8b48f", make);
    const second = tintedFrame(a, "avatar.body.front", "#e8b48f", make);
    expect(second).toBe(first);
    const composites = log.filter((c) => c[0] === "set globalCompositeOperation").map((c) => c[1]);
    expect(composites).toEqual(["multiply", "destination-in", "source-over"]);
    expect(tintedFrame(a, "avatar.body.front", "#000000", make)).not.toBe(first);
    expect(tintedFrame(atlas(), "avatar.body.front", "#e8b48f", make)).not.toBe(first);
    expect(tintedFrame(a, "nope", "#000000", make)).toBeNull();
  });
});

describe("tintedFrame with sources", () => {
  const fr = { x: 3, y: 4, w: 5, h: 6, anchor: [0, 0], tiles: [1, 1], blocks: false };
  const sheetAtlas = (sheet: object): Atlas => ({
    manifest: {
      ...manifest,
      frames: { ...manifest.frames, "avatar.top.u-x.stand.s": fr },
    } as never,
    image: {} as HTMLImageElement,
    sources: new Map([["avatar.top.u-x.stand.s", sheet as CanvasImageSource]]),
  });

  it("draws an overlay key from its source image; tint caches are per resolved image", () => {
    const sheet = {};
    const a = sheetAtlas(sheet);
    const log: Call[] = [];
    const make = () => fakeCanvas(log);
    const first = tintedFrame(a, "avatar.top.u-x.stand.s", "#e8b48f", make);
    expect(log.find((c) => c[0] === "drawImage")?.slice(1, 6)).toEqual([sheet, 3, 4, 5, 6]);
    expect(tintedFrame(a, "avatar.top.u-x.stand.s", "#e8b48f", make)).toBe(first);
    expect(tintedFrame(sheetAtlas({}), "avatar.top.u-x.stand.s", "#e8b48f", make)).not.toBe(first);
  });

  it("atlas without sources draws from atlas.image and caches per image as before", () => {
    const a = atlas();
    const log: Call[] = [];
    tintedFrame(a, "avatar.body.front", null, () => fakeCanvas(log));
    expect(log.find((c) => c[0] === "drawImage")?.[1]).toBe(a.image);
  });

  it("paintRoom draws a frame op with an overlay key from the source image", () => {
    const sheet = {};
    const a = sheetAtlas(sheet);
    const log: Call[] = [];
    const list = {
      bounds: { x: 0, y: 0, w: 32, h: 32 },
      ops: [
        {
          type: "frame",
          layer: "avatar",
          key: "avatar.top.u-x.stand.s",
          tint: null,
          x: 0,
          y: 0,
          w: 5,
          h: 6,
        },
      ],
    } as unknown as DrawList;
    expect(paintRoom(fakeCanvas(log), a, list, 10)).toBe(true);
    expect(log.find((c) => c[0] === "drawImage")?.[1]).toBe(sheet);
  });
});

/** A canvas whose context returns `pixels` from getImageData and records the other calls. */
function pixelCanvas(log: Call[], pixels: () => unknown, opts: unknown[] = []) {
  const ctx: Record<string, unknown> = {
    getImageData: pixels,
    putImageData: (...a: unknown[]) => log.push(["putImageData", ...a]),
    drawImage: (...a: unknown[]) => log.push(["drawImage", ...a]),
  };
  return {
    width: 0,
    height: 0,
    getContext: (_t: string, o?: unknown) => {
      opts.push(o);
      return new Proxy(ctx, {
        get: (t, n: string) => (n in t ? t[n] : () => log.push([n])),
        set: (t, n: string, v) => {
          t[n] = v;
          log.push([`set ${n}`, v]);
          return true;
        },
      });
    },
  } as unknown as HTMLCanvasElement;
}

describe("tintedFrame remap", () => {
  it("tintedFrame remaps via getImageData/putImageData", () => {
    const log: Call[] = [];
    const opts: unknown[] = [];
    // light index, outline, transparent
    const data = new Uint8ClampedArray([230, 230, 230, 255, 42, 49, 64, 255, 230, 230, 230, 0]);
    const out = tintedFrame(atlas(), "avatar.body.front", "#ffffff", () =>
      pixelCanvas(log, () => ({ data }), opts),
    );
    expect(out).not.toBeNull();
    expect(opts).toEqual([{ willReadFrequently: true }]);
    expect(log.some((c) => c[0] === "set globalCompositeOperation")).toBe(false);
    const put = log.find((c) => c[0] === "putImageData")!;
    expect(Array.from((put[1] as { data: Uint8ClampedArray }).data)).toEqual([
      230, 230, 230, 255, 42, 49, 64, 255, 230, 230, 230, 0,
    ]);
    const red = new Uint8ClampedArray([230, 230, 230, 255, 42, 49, 64, 255]);
    tintedFrame(atlas(), "avatar.body.front", "#ff0000", () =>
      pixelCanvas([], () => ({ data: red })),
    );
    expect(Array.from(red)).toEqual([230, 0, 0, 255, 42, 49, 64, 255]);
  });

  it("getImageData throwing falls back to multiply without throwing", () => {
    const log: Call[] = [];
    const out = tintedFrame(atlas(), "avatar.body.front", "#ff0000", () =>
      pixelCanvas(log, () => {
        throw new Error("SecurityError");
      }),
    );
    expect(out).not.toBeNull();
    expect(log.filter((c) => c[0] === "set globalCompositeOperation").map((c) => c[1])).toEqual([
      "multiply",
      "destination-in",
      "source-over",
    ]);
  });

  it("a null tint returns the plain frame, no getImageData, no composite", () => {
    const log: Call[] = [];
    const getImage = () => {
      throw new Error("must not read");
    };
    const out = tintedFrame(atlas(), "avatar.body.front", null, () => pixelCanvas(log, getImage));
    expect(out).not.toBeNull();
    expect(log.some((c) => c[0] === "set globalCompositeOperation")).toBe(false);
    expect(log.filter((c) => c[0] === "drawImage")).toHaveLength(1);
  });

  it("the recolour cache is per atlas and capped (LRU, TINT_CACHE_CAP)", () => {
    const a = atlas();
    const make = () => pixelCanvas([], () => undefined);
    const hex = (i: number) => `#${(i + 1).toString(16).padStart(6, "0")}`;
    const first = tintedFrame(a, "avatar.body.front", hex(0), make);
    const one = tintedFrame(a, "avatar.body.front", hex(1), make);
    for (let i = 2; i < TINT_CACHE_CAP; i++) tintedFrame(a, "avatar.body.front", hex(i), make);
    // a hit refreshes recency, so the next insert evicts hex(1) instead of hex(0)
    expect(tintedFrame(a, "avatar.body.front", hex(0), make)).toBe(first);
    tintedFrame(a, "avatar.body.front", hex(TINT_CACHE_CAP), make);
    expect(tintedFrame(a, "avatar.body.front", hex(0), make)).toBe(first);
    expect(tintedFrame(a, "avatar.body.front", hex(1), make)).not.toBe(one);
  });
});

describe("flipped frame op", () => {
  it("a flipped op draws inside its whole-pixel screenRect at 1, 1.3 and 2.5", () => {
    const op: Extract<DrawOp, { type: "frame" }> = {
      type: "frame",
      layer: "avatar",
      key: "avatar.body.front",
      tint: null,
      flip: true,
      x: 3,
      y: 5,
      w: 32,
      h: 32,
    };
    for (const zoom of [1, 1.3, 2.5]) {
      const log: Call[] = [];
      const bounds = { x: 0, y: 0, w: 64, h: 64 };
      const list = { ops: [op], bounds, seats: [], unknown: [] };
      expect(paintRoom(fakeCanvas(log), atlas(), list, zoom)).toBe(true);
      const d = screenRect({ x: 3, y: 5, w: 32, h: 32 }, bounds, zoom);
      const f = manifest.frames["avatar.body.front"];
      expect(
        log.filter((c) => ["save", "translate", "scale", "drawImage", "restore"].includes(c[0])),
      ).toEqual([
        ["save"],
        ["translate", d.left + d.width, d.top],
        ["scale", -1, 1],
        ["drawImage", {}, f.x, f.y, f.w, f.h, 0, 0, d.width, d.height],
        ["restore"],
      ]);
      expect(Number.isInteger(d.left + d.width) && Number.isInteger(d.top)).toBe(true);
    }
  });
});

describe("paintRoom screen op", () => {
  it("screen op fills its rect and draws no atlas frame", () => {
    const log: Call[] = [];
    const list = buildDrawList(layout, {}, manifest);
    list.ops.push({ type: "screen", layer: "overlay", x: 5, y: 6, w: 7, h: 8 });
    expect(paintRoom(fakeCanvas(log), atlas(), list, 2)).toBe(true);
    const d = dest({ x: 5, y: 6, w: 7, h: 8 }, list.bounds, 2);
    const at = log.findIndex((c) => c[0] === "fillRect" && c[1] === d[0] && c[2] === d[1]);
    expect(at).toBeGreaterThan(0);
    expect(log[at - 1]).toEqual(["set fillStyle", "rgba(125,211,252,.7)"]);
    expect(log.some((c) => c[0] === "drawImage" && c[6] === d[0] && c[7] === d[1])).toBe(false);
  });
});

describe("paintWalkers", () => {
  const bounds = { x: -8, y: -16, w: 100, h: 80 };
  const ops = (x: number) =>
    walkerOps(manifest, { seed: "m1", look: null }, { anim: "sit", dir: "s", frame: 0 }, x, 1);

  it("draws every frame of each walker at its whole-pixel screen rect with a per-walker alpha", () => {
    const log: Call[] = [];
    const canvas = fakeCanvas(log);
    const walkers = [
      { ops: ops(1), alpha: 0.5 },
      { ops: ops(2), alpha: 1 },
    ];
    expect(paintWalkers(canvas, atlas(), bounds, 2, walkers, () => fakeCanvas([]))).toBe(true);
    expect([canvas.width, canvas.height]).toEqual([200, 160]);
    const names = log.map((c) => c[0]);
    expect(names).toContain("clearRect");
    expect(log.some((c) => c[0] === "scale" || c[0] === "translate")).toBe(false);
    expect(log.filter((c) => c[0] === "set globalAlpha").map((c) => c[1])).toEqual([0.5, 1, 1]);
    expect(names.filter((n) => n === "drawImage")).toHaveLength(10);
    for (const c of log.filter((c) => c[0] === "drawImage")) {
      expect(Number.isInteger(c[6]) && Number.isInteger(c[7])).toBe(true);
    }
  });

  it("erases a painter's mask with destination-out after its ops, then restores source-over", () => {
    const log: Call[] = [];
    const frameMask = ops(1)[0];
    const mask: DrawOp[] = [
      frameMask,
      { type: "placeholder", layer: "furniture", x: 4, y: 4, w: 10, h: 6 },
      { type: "shadow", layer: "shadow", x: 0, y: 0, w: 5, h: 5 },
    ];
    expect(
      paintWalkers(fakeCanvas(log), atlas(), bounds, 2, [{ ops: ops(2), alpha: 0.5, mask }], () =>
        fakeCanvas([]),
      ),
    ).toBe(true);
    const out = log.findIndex(
      (c) => c[0] === "set globalCompositeOperation" && c[1] === "destination-out",
    );
    const back = log.findIndex(
      (c) => c[0] === "set globalCompositeOperation" && c[1] === "source-over",
    );
    expect(out).toBeGreaterThan(log.findLastIndex((c, i) => c[0] === "drawImage" && i < out));
    expect(back).toBeGreaterThan(out);
    const between = log.slice(out, back);
    expect(between.filter((c) => c[0] === "drawImage")).toHaveLength(1);
    expect(between.filter((c) => c[0] === "fillRect")).toHaveLength(1);
    expect(log[out - 1]).toEqual(["set globalAlpha", 1]);
  });

  it("at 1.3 sizes the canvas with canvasSize and draws frames at screenRect", () => {
    const log: Call[] = [];
    const canvas = fakeCanvas(log);
    const w = ops(1);
    expect(
      paintWalkers(canvas, atlas(), bounds, 1.3, [{ ops: w, alpha: 1 }], () => fakeCanvas([])),
    ).toBe(true);
    const c = canvasSize(bounds, 1.3);
    expect([canvas.width, canvas.height]).toEqual([c.w, c.h]);
    const first = w[0];
    const f = manifest.frames[first.key];
    const d = dest({ x: first.x, y: first.y, w: f.w, h: f.h }, bounds, 1.3);
    expect(log.filter((x) => x[0] === "drawImage").map((x) => x.slice(6, 10))).toContainEqual(d);
  });

  it("does not resize when the size is unchanged", () => {
    const canvas = fakeCanvas([]);
    paintWalkers(canvas, atlas(), bounds, 2, []);
    let sets = 0;
    Object.defineProperty(canvas, "width", {
      get: () => 200,
      set: () => {
        sets++;
      },
    });
    expect(paintWalkers(canvas, atlas(), bounds, 2, [])).toBe(true);
    expect(sets).toBe(0);
  });

  it("returns false over the canvas budget", () => {
    expect(paintWalkers(fakeCanvas([]), atlas(), { x: 0, y: 0, w: 1e6, h: 1e6 }, 4, [])).toBe(
      false,
    );
  });
});

describe("paintWalkers ambient ops (GAME-009)", () => {
  const bounds = { x: -8, y: -16, w: 100, h: 80 };

  it("fills a pulse op at its whole-pixel screenRect with PULSE_FILL, frames unchanged", () => {
    const log: Call[] = [];
    const rect = { x: 5, y: 6, w: 7, h: 8 };
    const steam = {
      type: "frame" as const,
      layer: "overlay" as const,
      key: "fx.steam.0",
      tint: null,
      x: 10,
      y: 12,
      w: manifest.frames["fx.steam.0"].w,
      h: manifest.frames["fx.steam.0"].h,
    };
    expect(
      paintWalkers(
        fakeCanvas(log),
        atlas(),
        bounds,
        2,
        [{ ops: [{ type: "pulse", ...rect }, steam], alpha: 1 }],
        () => fakeCanvas([]),
      ),
    ).toBe(true);
    const d = dest(rect, bounds, 2);
    const at = log.findIndex((c) => c[0] === "fillRect" && c[1] === d[0] && c[2] === d[1]);
    expect(at).toBeGreaterThan(0);
    expect(log[at]).toEqual(["fillRect", ...d]);
    expect(log[at - 1]).toEqual(["set fillStyle", PULSE_FILL]);
    const draws = log.filter((c) => c[0] === "drawImage");
    expect(draws).toHaveLength(1);
    expect([draws[0][6], draws[0][7]]).toEqual(dest(steam, bounds, 2).slice(0, 2));
  });

  it("fills a pixel op at its whole-pixel screenRect with its tone (GAME-040 zzz)", () => {
    const log: Call[] = [];
    const rect = { x: 5, y: 6, w: 4, h: 1 };
    paintWalkers(
      fakeCanvas(log),
      atlas(),
      bounds,
      2,
      [
        {
          ops: [
            { type: "pixel", tone: "paper", ...rect },
            { type: "pixel", tone: "ink", ...rect },
          ],
          alpha: 1,
        },
      ],
      () => fakeCanvas([]),
    );
    const d = dest(rect, bounds, 2);
    const fills = log.filter((c) => c[0] === "fillRect" && c[1] === d[0] && c[2] === d[1]);
    expect(fills).toHaveLength(2);
    const styles = log.filter((c) => c[0] === "set fillStyle").map((c) => c[1]);
    expect(styles).toEqual(["#eef1f5", "#202a3a"]);
  });

  it("draws painters in order: an idle mask erases before ambient ops are drawn", () => {
    const log: Call[] = [];
    const mask: DrawOp[] = [{ type: "placeholder", layer: "furniture", x: 4, y: 4, w: 10, h: 6 }];
    paintWalkers(
      fakeCanvas(log),
      atlas(),
      bounds,
      2,
      [
        { ops: [], alpha: 1, mask },
        { ops: [{ type: "pulse", x: 5, y: 6, w: 7, h: 8 }], alpha: 1 },
      ],
      () => fakeCanvas([]),
    );
    const erase = log.findIndex(
      (c) => c[0] === "set globalCompositeOperation" && c[1] === "destination-out",
    );
    const pulse = log.findIndex((c) => c[0] === "set fillStyle" && c[1] === PULSE_FILL);
    expect(erase).toBeGreaterThan(0);
    expect(pulse).toBeGreaterThan(erase);
  });

  it("paintRoom ignores `list.ambient`", () => {
    const plain = buildDrawList(layout, {}, manifest);
    const withAmbient = {
      ...plain,
      ambient: [
        {
          kind: "pulse" as const,
          id: "a",
          seed: 1,
          ms: 500,
          n: 2,
          x: 5,
          y: 6,
          baseY: 32,
          w: 7,
          h: 8,
        },
      ],
    };
    const a: Call[] = [];
    const b: Call[] = [];
    expect(paintRoom(fakeCanvas(a), atlas(), plain, 2)).toBe(true);
    expect(paintRoom(fakeCanvas(b), atlas(), withAmbient, 2)).toBe(true);
    expect(b).toEqual(a);
  });
});

describe("paintRoom mine highlight (LAY-06)", () => {
  const mineLayout: RoomLayout = {
    w: 6,
    h: 4,
    floors: [],
    fixtures: [],
    seats: [{ id: "s", code: "A1", sprite: "desk.single", x: 2, y: 1, rotation: 0 }],
  };
  const views = { s: { state: "mine" as const, avatarSeed: "m", name: "Me", look: null } };

  it("paints the mine seat as a faint outline, no fill", () => {
    const list = buildDrawList(mineLayout, views, manifest);
    const outline = list.ops.find((o) => (o.type as string) === "outline")!;
    expect(outline).toBeDefined();
    expect(list.ops.filter((o) => (o.type as string) === "outline")).toHaveLength(1);
    for (const zoom of [1, 2, 3.5]) {
      const log: Call[] = [];
      paintRoom(fakeCanvas(log), atlas(), list, zoom, () => fakeCanvas([]));
      const d = dest(outline, list.bounds, zoom);
      const [x, y, w, h] = d;
      const lw = Math.max(1, Math.round(2 * zoom));
      // No fillRect covers the whole box.
      expect(
        log.some(
          (c) => c[0] === "fillRect" && c[1] === x && c[2] === y && c[3] === w && c[4] === h,
        ),
      ).toBe(false);
      const at = log.findIndex((c) => c[0] === "set globalAlpha" && c[1] === 0.2);
      expect(at).toBeGreaterThan(0);
      expect(log[at - 1]).toEqual(["save"]);
      expect(log[at + 1]).toEqual(["set fillStyle", "#14b8a6"]);
      const rects = log.slice(at + 2, at + 6);
      expect(rects).toEqual([
        ["fillRect", x, y, w, lw],
        ["fillRect", x, y + h - lw, w, lw],
        ["fillRect", x, y + lw, lw, h - 2 * lw],
        ["fillRect", x + w - lw, y + lw, lw, h - 2 * lw],
      ]);
      expect(log[at + 6]).toEqual(["restore"]);
      for (const r of rects) for (const n of r.slice(1)) expect(Number.isInteger(n)).toBe(true);
      const mine = manifest.frames["state.mine.tint"]!;
      expect(log.some((c) => c[0] === "drawImage" && c[2] === mine.x && c[3] === mine.y)).toBe(
        false,
      );
    }
  });

  it("small box: line width clamps so the edges never overlap", () => {
    const list: DrawList = {
      ...buildDrawList(mineLayout, views, manifest),
      ops: [{ type: "outline", x: 0, y: 0, w: 3, h: 2 } as unknown as DrawOp],
      bounds: { x: 0, y: 0, w: 3, h: 2 },
    } as DrawList;
    const log: Call[] = [];
    paintRoom(fakeCanvas(log), atlas(), list, 3.5, () => fakeCanvas([]));
    const rects = log.filter((c) => c[0] === "fillRect");
    const [bx, by, bw, bh] = dest(list.ops[0], list.bounds, 3.5);
    for (const r of rects) {
      expect(r[1]).toBeGreaterThanOrEqual(bx);
      expect(r[2]).toBeGreaterThanOrEqual(by);
      expect((r[1] as number) + (r[3] as number)).toBeLessThanOrEqual(bx + bw);
      expect((r[2] as number) + (r[4] as number)).toBeLessThanOrEqual(by + bh);
      expect(r[3]).toBeGreaterThan(0);
      expect(r[4]).toBeGreaterThan(0);
    }
    expect(rects.length).toBeGreaterThan(0);
  });
});

describe("paintWalkers depth options (GAME-029)", () => {
  const bounds = { x: -8, y: -16, w: 100, h: 80 };
  const body = walkerOps(
    manifest,
    { seed: "m1", look: null },
    { anim: "stand", dir: "s", frame: 0 },
    1,
    1,
  );
  const composite = (log: Call[]) =>
    log.filter((c) => c[0] === "set globalCompositeOperation").map((c) => c[1]);

  it("erases a loaded image mask by drawing it with destination-out; an unloaded one by its box", () => {
    const image: DrawOp = {
      type: "image",
      layer: "furniture",
      src: "k",
      version: 1,
      x: 4,
      y: 4,
      w: 10,
      h: 6,
    };
    const sentinel = { sentinel: true } as unknown as CanvasImageSource;
    const run = (images: (src: string, version: number) => CanvasImageSource | null) => {
      const log: Call[] = [];
      paintWalkers(
        fakeCanvas(log),
        atlas(),
        bounds,
        2,
        [{ ops: body, alpha: 1, mask: [image] }],
        () => fakeCanvas([]),
        { images },
      );
      const out = log.findIndex(
        (c) => c[0] === "set globalCompositeOperation" && c[1] === "destination-out",
      );
      const back = log.findIndex(
        (c) =>
          c[0] === "set globalCompositeOperation" && c[1] === "source-over" && log.indexOf(c) > out,
      );
      return log.slice(out, back);
    };
    const d = dest(image, bounds, 2);
    const loaded = run(() => sentinel);
    expect(loaded.filter((c) => c[0] === "fillRect")).toHaveLength(0);
    expect(loaded.filter((c) => c[0] === "drawImage")).toEqual([["drawImage", sentinel, ...d]]);
    const unloaded = run(() => null);
    expect(unloaded.filter((c) => c[0] === "drawImage")).toHaveLength(0);
    expect(unloaded.filter((c) => c[0] === "fillRect")).toEqual([["fillRect", ...d]]);
  });

  it("draws top ops after every painter with source-atop, then restores source-over", () => {
    const log: Call[] = [];
    const outline: DrawOp = { type: "outline", layer: "overlay", x: 8, y: 8, w: 64, h: 32 };
    const state = manifest.frames["state.pending"];
    const frame: DrawOp = {
      type: "frame",
      layer: "overlay",
      key: "state.pending",
      tint: null,
      x: 20,
      y: 20,
      w: state.w,
      h: state.h,
    };
    paintWalkers(
      fakeCanvas(log),
      atlas(),
      bounds,
      2,
      [{ ops: body, alpha: 1 }],
      () => fakeCanvas([]),
      {
        top: [outline, frame],
      },
    );
    const atop = log.findIndex(
      (c) => c[0] === "set globalCompositeOperation" && c[1] === "source-atop",
    );
    expect(atop).toBeGreaterThan(log.findLastIndex((c, i) => c[0] === "drawImage" && i < atop));
    const after = log.slice(atop);
    expect(after.filter((c) => c[0] === "fillRect")).toHaveLength(4);
    expect(after.filter((c) => c[0] === "drawImage")).toHaveLength(1);
    expect(composite(log).at(-1)).toBe("source-over");
  });

  it("without top, no source-atop call", () => {
    const log: Call[] = [];
    paintWalkers(fakeCanvas(log), atlas(), bounds, 2, [{ ops: body, alpha: 1 }], () =>
      fakeCanvas([]),
    );
    expect(composite(log)).not.toContain("source-atop");
    paintWalkers(
      fakeCanvas(log),
      atlas(),
      bounds,
      2,
      [{ ops: body, alpha: 1 }],
      () => fakeCanvas([]),
      { top: [] },
    );
    expect(composite(log)).not.toContain("source-atop");
  });
});

describe("paintRoom plan image", () => {
  const B = { x: 16, y: 8, w: 200, h: 100 };
  const RECT = { x: 32, y: 24, w: 96, h: 48 };
  const PLAN = {} as CanvasImageSource;
  const op = (layer: string, src: string): DrawOp =>
    ({ type: "image", layer, src, version: 1, x: 40, y: 30, w: 8, h: 8 }) as DrawOp;
  const listOf = (ops: DrawOp[]): DrawList => ({ ops, bounds: B, seats: [], unknown: [] });
  const sources: Record<string, CanvasImageSource> = {};
  const images = (src: string) => (sources[src] ??= { id: src } as unknown as CanvasImageSource);
  const drawOrder = (log: Call[]) =>
    log
      .filter((c) => c[0] === "drawImage")
      .map((c) => (c[1] === PLAN ? "plan" : (c[1] as { id: string }).id));
  const run = (
    ops: DrawOp[],
    plan?: { src: CanvasImageSource; rect: typeof RECT; alpha: number },
  ) => {
    const log: Call[] = [];
    paintRoom(fakeCanvas(log), atlas(), listOf(ops), 1.5, undefined, images, plan);
    return log;
  };
  const plan = { src: PLAN, rect: RECT, alpha: 0.4 };

  it("drawn between the last floor op and the first wall op", () => {
    const log = run(
      [op("floor", "f1"), op("floor", "f2"), op("wall", "w1"), op("furniture", "d1")],
      plan,
    );
    expect(drawOrder(log)).toEqual(["f1", "f2", "plan", "w1", "d1"]);
  });
  it("drawn last when every op is floor; first when there is no floor op", () => {
    expect(drawOrder(run([op("floor", "f1")], plan))).toEqual(["f1", "plan"]);
    expect(drawOrder(run([op("wall", "w1")], plan))).toEqual(["plan", "w1"]);
  });
  it("uses screenRect with the bounds origin at zoom 1.5", () => {
    const log = run([op("floor", "f1")], plan);
    expect(log).toContainEqual(["drawImage", PLAN, ...dest(RECT, B, 1.5)]);
  });
  it("sets globalAlpha inside save/restore and smoothing on; nothing drawn at alpha 0; nothing extra without plan", () => {
    const log = run([op("floor", "f1")], plan);
    const at = log.findIndex((c) => c[0] === "drawImage" && c[1] === PLAN);
    const save = log.lastIndexOf(
      log
        .slice(0, at)
        .reverse()
        .find((c) => c[0] === "save")!,
    );
    expect(save).toBeGreaterThan(-1);
    expect(log.slice(save, at)).toContainEqual(["set globalAlpha", 0.4]);
    expect(log.slice(save, at)).toContainEqual(["set imageSmoothingEnabled", true]);
    expect(log.slice(save, at)).toContainEqual(["set imageSmoothingQuality", "high"]);
    expect(log[at + 1]).toEqual(["restore"]);
    expect(drawOrder(run([op("floor", "f1")], { ...plan, alpha: 0 }))).toEqual(["f1"]);
    expect(drawOrder(run([op("floor", "f1")]))).toEqual(["f1"]);
  });
  it("paintExport never draws a plan", () => {
    const log: Call[] = [];
    paintExport(fakeCanvas(log), atlas(), listOf([op("floor", "f1")]), 2, {}, images);
    expect(drawOrder(log)).toEqual(["f1"]);
  });
});

describe("paintExport", () => {
  const seated: RoomLayout = {
    ...layout,
    seats: [{ id: "s1", code: "A1", sprite: "desk.single", x: 1, y: 1, rotation: 0 }],
  };
  it("draws the labels after the ops", () => {
    const log: Call[] = [];
    const list = buildDrawList(seated, {}, manifest);
    expect(paintExport(fakeCanvas(log), atlas(), list, 2, {})).toBe(true);
    const text = log.findIndex((c) => c[0] === "fillText");
    expect(text).toBeGreaterThan(-1);
    expect(log[text]![1]).toBe("A1");
    expect(log.slice(text).some((c) => c[0] === "drawImage")).toBe(false);
    expect(log.slice(0, text).some((c) => c[0] === "drawImage")).toBe(true);
  });
  it("returns false over the canvas budget", () => {
    const log: Call[] = [];
    const list = buildDrawList(seated, {}, manifest);
    expect(paintExport(fakeCanvas(log), atlas(), list, 4000, {})).toBe(false);
    expect(log.some((c) => c[0] === "fillText")).toBe(false);
  });
});
