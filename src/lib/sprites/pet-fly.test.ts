import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FLY_PERIOD_MS,
  FLY_RX_PX,
  FLY_RY_PX,
  FLY_STEP_MS,
  FLY_TOP_PX,
  flyFrameKey,
  flyOffset,
  flyOps,
  hasFlier,
  staticPetOps,
} from "./pet-fly";
import { petOps, type PetRest } from "./pet";
import { TILE } from "./placement";
import type { SpriteManifest } from "./types";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const B = "pet.butterfly";
const at = { x: 3, y: 4, headY: 4 * TILE };
const laps = Array.from({ length: FLY_PERIOD_MS / FLY_STEP_MS }, (_, i) => i * FLY_STEP_MS);
const rest = (over: Partial<PetRest> = {}): PetRest => ({
  seatId: "seat",
  memberId: "m1",
  prefix: B,
  x: 3,
  y: 4,
  dir: "s",
  tileX: 3,
  tileY: 4,
  dx: 0,
  ...over,
});

describe("flyOffset", () => {
  it("is periodic, bounded by the ellipse and constant within a 125 ms step", () => {
    for (const c of laps) {
      const o = flyOffset(c + 1000, "m1");
      expect(flyOffset(c + 1000 + FLY_PERIOD_MS, "m1")).toEqual(o);
      expect(flyOffset(c + 1000 + FLY_STEP_MS - 1, "m1")).toEqual(o);
      expect(Math.abs(o.dx)).toBeLessThanOrEqual(FLY_RX_PX);
      expect(Math.abs(o.dy)).toBeLessThanOrEqual(FLY_RY_PX);
    }
    const dxs = new Set(laps.map((c) => flyOffset(c, "m1").dx));
    expect(dxs.size).toBeGreaterThan(8);
  });

  it("is deterministic per seed; seeds differ; the direction bit flips the travel", () => {
    expect(flyOffset(777, "a")).toEqual(flyOffset(777, "a"));
    const seeds = Array.from({ length: 12 }, (_, i) => `seed${i}`);
    const at0 = new Set(seeds.map((s) => JSON.stringify(flyOffset(0, s))));
    expect(at0.size).toBeGreaterThan(3);
    // dy sequence over a lap goes up first for one direction and down first for the other.
    const dirs = new Set(
      seeds.map((s) => {
        const a = flyOffset(0, s);
        const b = flyOffset(FLY_STEP_MS * 3, s);
        return Math.sign(b.dy - a.dy) || Math.sign(b.dx - a.dx);
      }),
    );
    expect(dirs.size).toBeGreaterThan(1);
  });

  it("wing frame cycles 0..3 on 125 ms steps", () => {
    const frames = [0, 1, 2, 3, 4, 5].map((i) => flyOffset(i * FLY_STEP_MS, "m1").frame);
    expect(frames.slice(0, 4).sort()).toEqual([0, 1, 2, 3]);
    expect(frames[4]).toBe(frames[0]);
    expect(frames[5]).toBe(frames[1]);
  });

  it("facing: mirrored while dx decreases, not while it increases", () => {
    for (const s of ["m1", "m2", "zz"]) {
      for (const c of laps) {
        const a = flyOffset(c, s);
        const b = flyOffset(c + FLY_STEP_MS, s);
        if (b.dx < a.dx - 1) expect(a.flip).toBe(true);
        if (b.dx > a.dx + 1) expect(a.flip).toBe(false);
      }
    }
  });
});

describe("flyOps", () => {
  it("body cell top stays in [headY - 5, headY + 1] over a full lap", () => {
    for (const c of laps) {
      const { body } = flyOps(manifest, B, at, "m1", c);
      expect(body).not.toBeNull();
      expect(body!.y).toBeGreaterThanOrEqual(at.headY - 5);
      expect(body!.y).toBeLessThanOrEqual(at.headY + 1);
      expect(body!.y).toBe(at.headY + FLY_TOP_PX + flyOffset(c, "m1").dy);
      expect(body!.key).toMatch(/^pet\.butterfly\.walk\.[es]\.[0-3]$/);
    }
  });

  it("shadow stays on the owner's ground line, x follows dx", () => {
    for (const c of laps) {
      const { shadow } = flyOps(manifest, B, at, "m1", c);
      const dx = flyOffset(c, "m1").dx;
      expect(shadow).toMatchObject({
        key: "pet.shadow",
        y: Math.round(at.y * TILE) + 16,
        x: Math.round(at.x * TILE) + 8 + dx,
      });
    }
  });

  it("near half is front, far half is not", () => {
    const fronts = laps.map((c) => [flyOffset(c, "m1").dy, flyOps(manifest, B, at, "m1", c).front]);
    for (const [dy, front] of fronts) expect(front).toBe((dy as number) >= 0);
  });

  it("still: same ops at any clock, walk.s.0 at the top-centre", () => {
    const a = flyOps(manifest, B, at, "m1", null);
    expect(a.front).toBe(false);
    expect(a.body).toMatchObject({
      key: "pet.butterfly.walk.s.0",
      x: Math.round(at.x * TILE) + 8,
      y: at.headY + FLY_TOP_PX - FLY_RY_PX,
    });
    expect(flyOps(manifest, B, at, "other", null)).toEqual(a);
  });

  it("missing frames draw nothing", () => {
    const f = flyOps({ ...manifest, frames: {} }, B, at, "m1", 0);
    expect(f).toEqual({ shadow: null, body: null, front: false });
  });
});

describe("staticPetOps", () => {
  it("equals petOps for a non-flying pet", () => {
    for (const prefix of ["pet.shiba", "pet.snake", "pet.snowman", "pet.cat_orange"]) {
      const r = rest({ prefix });
      expect(staticPetOps(manifest, r, 123)).toEqual(petOps(manifest, r, false));
    }
  });

  it("a flier is the still flyOps at headY (fallback: the owner tile top)", () => {
    const f = flyOps(manifest, B, { x: 3, y: 4, headY: 100 }, "m1", null);
    expect(staticPetOps(manifest, rest(), 100)).toEqual([f.shadow, f.body]);
    const g = flyOps(manifest, B, { x: 3, y: 4, headY: 4 * TILE }, "m1", null);
    expect(staticPetOps(manifest, rest())).toEqual([g.shadow, g.body]);
  });
});

describe("flyFrameKey / hasFlier", () => {
  it("changes only on 125 ms steps; empty with no flier or still", () => {
    expect(flyFrameKey(true, 1000)).toBe(flyFrameKey(true, 1000 + FLY_STEP_MS - 1));
    expect(flyFrameKey(true, 1000)).not.toBe(flyFrameKey(true, 1000 + FLY_STEP_MS));
    expect(flyFrameKey(false, 1000)).toBe("");
  });

  it("hasFlier", () => {
    expect(hasFlier([undefined, "pet.shiba"])).toBe(false);
    expect(hasFlier(["pet.shiba", B])).toBe(true);
  });
});
