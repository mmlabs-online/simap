import { describe, expect, it } from "vitest";
import { SEASONS } from "./season";
import {
  advanceClock,
  createFlakes,
  drawFlakes,
  resizeFlakes,
  SNOW_LOOKS,
  SNOW_MAX,
  SNOW_OFF_QUERY,
  SNOW_SPRITE_PX,
  snowCount,
  snowLook,
  hasSnowLook,
  stepFlakes,
  type Flake,
  type SnowCtx,
} from "./snow";

const seq = (...v: number[]) => {
  let i = 0;
  return () => v[i++ % v.length]!;
};
const fakeCtx = () => {
  const calls: string[] = [];
  const ctx: SnowCtx = {
    fillStyle: "",
    globalAlpha: 1,
    clearRect: () => calls.push("clear"),
    fillRect: (x, y, w, h) => calls.push(`${String(ctx.fillStyle)}|${x},${y},${w},${h}`),
    drawImage: (_img, x, y, w, h) => calls.push(`img@${ctx.globalAlpha}|${x},${y},${w},${h}`),
  };
  return { ctx, calls };
};

describe("snow model", () => {
  it("snowCount: 390x844 -> 22, 1440x900 -> 86, 1920x1080 -> 120 (cap), 3840x2160 -> 120, 0/negative/NaN -> 0", () => {
    expect(snowCount(390, 844)).toBe(22);
    expect(snowCount(1440, 900)).toBe(86);
    expect(snowCount(1920, 1080)).toBe(SNOW_MAX);
    expect(snowCount(3840, 2160)).toBe(SNOW_MAX);
    expect(snowCount(0, 100)).toBe(0);
    expect(snowCount(-5, 100)).toBe(0);
    expect(snowCount(NaN, 100)).toBe(0);
  });

  it("createFlakes: count flakes; size in {2,3,4}; positions inside [0,w)x[0,h); speed 20..60 with size bands; |vx| <= 8", () => {
    for (const rng of [seq(0), seq(0.999999), seq(0.1, 0.5, 0.9, 0.3, 0.7)]) {
      const fl = createFlakes(30, 200, 100, rng);
      expect(fl).toHaveLength(30);
      for (const f of fl) {
        expect([2, 3, 4]).toContain(f.size);
        expect(f.x).toBeGreaterThanOrEqual(0);
        expect(f.x).toBeLessThan(200);
        expect(f.y).toBeGreaterThanOrEqual(0);
        expect(f.y).toBeLessThan(100);
        expect(f.vy).toBeGreaterThanOrEqual(20);
        expect(f.vy).toBeLessThanOrEqual(60);
        expect(Math.abs(f.vx)).toBeLessThanOrEqual(8);
      }
    }
  });

  it("size weights: rng below 0.5 -> 2, below 0.85 -> 3, else 4", () => {
    const size = (r: number) => createFlakes(1, 10, 10, seq(r, 0, 0, 0, 0))[0]!.size;
    expect([size(0.49), size(0.5), size(0.84), size(0.85), size(0.99)]).toEqual([2, 3, 3, 4, 4]);
  });

  it("stepFlakes: moves by v*dt; below h respawns at y = -SNOW_SPRITE_PX[size] (fully above the top) with a new x; x wraps modulo w (both sides)", () => {
    const fl: Flake[] = [
      { x: 10, y: 10, size: 2, vy: 30, vx: 5 },
      { x: 10, y: 99, size: 3, vy: 30, vx: 0 },
      { x: 99, y: 0, size: 2, vy: 0, vx: 10 },
      { x: 1, y: 0, size: 2, vy: 0, vx: -10 },
    ];
    stepFlakes(fl, 1, 100, 100, () => 0.5);
    expect(fl[0]).toMatchObject({ x: 15, y: 40 });
    expect(fl[1]).toMatchObject({ y: -SNOW_SPRITE_PX[3], x: 50 });
    expect(fl[2]!.x).toBe(9);
    expect(fl[3]!.x).toBe(91);
  });

  it("resizeFlakes adds/removes to the target, never above 120; existing x outside the new width wraps; new flakes get a random y in [0,h)", () => {
    const fl = createFlakes(10, 390, 844, seq(0.3));
    resizeFlakes(fl, 3840, 2160, seq(0.5));
    expect(fl).toHaveLength(SNOW_MAX);
    expect(fl[119]!.y).toBeGreaterThanOrEqual(0);
    expect(fl[119]!.y).toBeLessThan(2160);
    fl[0]!.x = 3000;
    resizeFlakes(fl, 390, 844, seq(0.5));
    expect(fl).toHaveLength(22);
    expect(fl.every((f) => f.x >= 0 && f.x < 390)).toBe(true);
  });

  it("advanceClock: 33.3 ms -> 1 step; 16 ms twice -> 0 then 0, 33.5 ms total -> 1; 5000 ms gap clamps to 3 steps; remainder carried", () => {
    expect(advanceClock(0, 33.4).steps).toBe(1);
    const a = advanceClock(0, 16);
    expect(a.steps).toBe(0);
    const b = advanceClock(a.acc, 16);
    expect(b.steps).toBe(0);
    expect(advanceClock(b.acc, 1.5).steps).toBe(1);
    expect(advanceClock(0, 5000).steps).toBe(3);
    expect(advanceClock(0, 40).acc).toBeCloseTo(40 - 100 / 3, 5);
  });

  it("drawFlakes dark: clearRect once, one fillRect per flake at rounded coordinates, no edge", () => {
    const { ctx, calls } = fakeCtx();
    const look = snowLook("christmas", "dark")!;
    drawFlakes(ctx, [{ x: 1.6, y: 2.4, size: 2, vy: 0, vx: 0 }], 10, 10, look);
    expect(calls).toEqual(["clear", `${look.flake[0]}|2,2,2,2`]);
  });

  it("drawFlakes with an edge colour (square fallback): four 1 px edge strips around each flake, then the square", () => {
    const { ctx, calls } = fakeCtx();
    const look = { ...snowLook("christmas", "light")!, edge: "rgba(100,116,139,0.45)" };
    drawFlakes(ctx, [{ x: 5, y: 5, size: 3, vy: 0, vx: 0 }], 20, 20, look);
    const e = look.edge;
    expect(calls).toEqual([
      "clear",
      `${e}|4,4,5,1`,
      `${e}|4,8,5,1`,
      `${e}|4,5,1,3`,
      `${e}|8,5,1,3`,
      `${look.flake[1]}|5,5,3,3`,
    ]);
  });

  it("drawFlakes with a loaded sprite: clearRect once, one drawImage per flake at rounded coordinates and SNOW_SPRITE_PX, alpha per size, no squares; alpha reset to 1", () => {
    const { ctx, calls } = fakeCtx();
    const look = snowLook("christmas", "light")!;
    const img = {} as CanvasImageSource;
    drawFlakes(
      ctx,
      [
        { x: 1.6, y: 2.4, size: 4, vy: 0, vx: 0 },
        { x: 5, y: 5, size: 2, vy: 0, vx: 0 },
      ],
      100,
      100,
      look,
      img,
    );
    expect(calls).toEqual([
      "clear",
      `img@${look.alpha[0]}|5,5,${SNOW_SPRITE_PX[2]},${SNOW_SPRITE_PX[2]}`,
      `img@${look.alpha[2]}|2,2,${SNOW_SPRITE_PX[4]},${SNOW_SPRITE_PX[4]}`,
    ]);
    expect(ctx.globalAlpha).toBe(1);
  });

  it("snowLook: christmas dark/light use the snowflake image with alpha <= 0.8; null season, unknown season, unknown theme -> null; every alpha in the colour strings <= 0.8", () => {
    expect(snowLook("christmas", "dark")!.sprite).toBe("/seasons/christmas/snowflake.svg");
    expect(snowLook("christmas", "light")!.sprite).toBe("/seasons/christmas/snowflake.svg");
    for (const t of ["dark", "light"])
      for (const a of snowLook("christmas", t)!.alpha) expect(a).toBeLessThanOrEqual(0.8);
    expect(snowLook(null, "dark")).toBeNull();
    expect(snowLook("easter", "dark")).toBeNull();
    expect(snowLook("christmas", "sepia")).toBeNull();
    for (const l of Object.values(SNOW_LOOKS)) {
      for (const look of [l.dark, l.light]) {
        for (const c of [...look.flake, look.edge ?? ""]) {
          const m = /,\s*([\d.]+)\)$/.exec(c);
          if (c) expect(Number(m![1])).toBeLessThanOrEqual(0.8);
        }
      }
    }
  });

  it("a season that defines snowfall has a SNOW_LOOKS entry, or no look and hasSnowLook false (tet until SIM-256)", () => {
    for (const s of SEASONS) {
      if (!(s.effects as readonly string[]).includes("snowfall")) continue;
      if (s.key === "tet") {
        expect(SNOW_LOOKS[s.key]).toBeUndefined();
        expect(hasSnowLook(s.key)).toBe(false);
      } else {
        expect(SNOW_LOOKS[s.key]).toBeDefined();
        expect(hasSnowLook(s.key)).toBe(true);
      }
    }
  });

  it("hasSnowLook: christmas true, tet false until SIM-256, unknown false", () => {
    expect(hasSnowLook("christmas")).toBe(true);
    expect(hasSnowLook("tet")).toBe(false);
    for (const v of [null, undefined, "", "easter", 5]) expect(hasSnowLook(v)).toBe(false);
  });

  it("SNOW_OFF_QUERY is '(prefers-reduced-motion: reduce), (forced-colors: active)'", () => {
    expect(SNOW_OFF_QUERY).toBe("(prefers-reduced-motion: reduce), (forced-colors: active)");
  });
});
