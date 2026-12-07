import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AMBIENT_TICK_MS,
  ambientFrameKey,
  ambientIndex,
  ambientOn,
  ambientPainters,
  ambientTicking,
} from "./ambient";
import type { AmbientItem } from "./placement";
import type { SpriteManifest } from "./types";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const steam = (over: Partial<AmbientItem> = {}): AmbientItem =>
  ({
    kind: "frames",
    id: "m",
    seed: 0,
    ms: 250,
    n: 3,
    keys: ["fx.steam.0", "fx.steam.1", "fx.steam.2"],
    x: 10,
    y: 20,
    baseY: 64,
    ...over,
  }) as AmbientItem;
const pulse = (over: Partial<AmbientItem> = {}): AmbientItem =>
  ({
    kind: "pulse",
    id: "p",
    seed: 0,
    ms: 500,
    n: 2,
    x: 1,
    y: 2,
    baseY: 96,
    w: 3,
    h: 4,
    ...over,
  }) as AmbientItem;

describe("ambientIndex", () => {
  it("frame boundaries at k = ms/125 ticks, wraps after n frames", () => {
    const seq = Array.from({ length: 14 }, (_, t) => ambientIndex(3, 250, t * 125, 0));
    expect(seq).toEqual([0, 0, 1, 1, 2, 2, 0, 0, 1, 1, 2, 2, 0, 0]);
    expect(ambientIndex(3, 250, 249, 0)).toBe(0);
    expect(ambientIndex(3, 250, 250, 0)).toBe(1);
  });

  it("phase is a whole number of ticks from the seed; two seeds differ", () => {
    expect(ambientIndex(3, 250, 0, 2)).toBe(1);
    expect(ambientIndex(3, 250, 0, 4)).toBe(2);
    expect(ambientIndex(3, 250, 0, 6)).toBe(0);
    const a = Array.from({ length: 12 }, (_, t) => ambientIndex(3, 250, t * 125, 0));
    const b = Array.from({ length: 12 }, (_, t) => ambientIndex(3, 250, t * 125, 2));
    expect(b).not.toEqual(a);
    // a change inside a tick never happens: the index is constant between grid points
    for (let t = 0; t < 125; t++)
      expect(ambientIndex(3, 250, 500 + t, 3)).toBe(ambientIndex(3, 250, 500, 3));
  });

  it("ms below 125 or not a multiple is clamped to at least 1 tick (never sub-125 ms)", () => {
    expect(Array.from({ length: 4 }, (_, t) => ambientIndex(2, 50, t * 125, 0))).toEqual([
      0, 1, 0, 1,
    ]);
    expect(Array.from({ length: 6 }, (_, t) => ambientIndex(2, 200, t * 125, 0))).toEqual([
      0, 1, 0, 1, 0, 1,
    ]);
    expect(ambientIndex(2, 0, 124, 0)).toBe(0);
    expect(ambientIndex(2, 0, 125, 0)).toBe(1);
  });
});

describe("ambientFrameKey", () => {
  const items: AmbientItem[] = Array.from({ length: 50 }, (_, i) => {
    const ms = [125, 250, 375, 500, 1000][i % 5];
    return i % 2 === 0
      ? steam({ id: `s${i}`, seed: i * 7919, ms, n: 2 + (i % 4) })
      : pulse({ id: `p${i}`, seed: i * 104729, ms });
  });

  it("is stable within a 125 ms tick; every change falls on a multiple of 125 ms", () => {
    let prev = ambientFrameKey(items, 0);
    for (let t = 1; t < 4000; t++) {
      const k = ambientFrameKey(items, t);
      if (k !== prev) expect(t % AMBIENT_TICK_MS, `t=${t}`).toBe(0);
      prev = k;
    }
  });

  it("changes at most 8 times in any 1000 ms window for 50 items of mixed ms and seeds", () => {
    for (const start of [0, 37, 500, 1013]) {
      let prev = ambientFrameKey(items, start);
      let changes = 0;
      for (let t = start + 1; t <= start + 1000; t++) {
        const k = ambientFrameKey(items, t);
        if (k !== prev) changes++;
        prev = k;
      }
      expect(changes, `start ${start}`).toBeLessThanOrEqual(8);
      expect(changes).toBeGreaterThan(0);
    }
  });
});

describe("ambientPainters", () => {
  it("over frames at item x/y with manifest w/h, layer overlay, no tint; pulse only on frame 1; a key missing from the manifest is skipped", () => {
    const f1 = manifest.frames["fx.steam.1"];
    const [p] = ambientPainters([steam()], 250, manifest);
    expect(p).toEqual({
      id: "m",
      baseY: 64,
      alpha: 1,
      ops: [
        {
          type: "frame",
          layer: "overlay",
          key: "fx.steam.1",
          tint: null,
          x: 10,
          y: 20,
          w: f1.w,
          h: f1.h,
        },
      ],
    });
    expect(ambientPainters([pulse()], 0, manifest)).toEqual([]);
    expect(ambientPainters([pulse()], 500, manifest)).toEqual([
      { id: "p", baseY: 96, alpha: 1, ops: [{ type: "pulse", x: 1, y: 2, w: 3, h: 4 }] },
    ]);
    expect(
      ambientPainters([steam({ keys: ["fx.nope", "fx.nope", "fx.nope"] } as never)], 0, manifest),
    ).toEqual([]);
  });
});

describe("ambientOn and ambientTicking", () => {
  it("ambientOn false under reduced, failed or no presence view; true otherwise", () => {
    const base = { presenceView: true, reduced: false, failed: false };
    expect(ambientOn(base)).toBe(true);
    expect(ambientOn({ ...base, reduced: true })).toBe(false);
    expect(ambientOn({ ...base, failed: true })).toBe(false);
    expect(ambientOn({ ...base, presenceView: false })).toBe(false);
  });

  it("ambientTicking false when hidden or no items", () => {
    expect(ambientTicking({ items: 2, hidden: false })).toBe(true);
    expect(ambientTicking({ items: 2, hidden: true })).toBe(false);
    expect(ambientTicking({ items: 0, hidden: false })).toBe(false);
  });
});
