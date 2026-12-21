import { describe, expect, it } from "vitest";
import { SEASONS } from "./season";
import {
  advanceClock,
  createFlakes,
  createPiece,
  createPieces,
  drawFlakes,
  drawPieces,
  resizeFlakes,
  SNOW_LOOKS,
  SNOW_MAX,
  SNOW_OFF_QUERY,
  SNOW_SPRITE_PX,
  TET_BLOSSOM,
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
    setTransform: (a, b, c, d, e, f) => calls.push(`tf|${a},${b},${c},${d},${e},${f}`),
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

  it("every season that defines snowfall has a SNOW_LOOKS entry and hasSnowLook true", () => {
    for (const s of SEASONS) {
      if (!(s.effects as readonly string[]).includes("snowfall")) continue;
      expect(SNOW_LOOKS[s.key]).toBeDefined();
      expect(hasSnowLook(s.key)).toBe(true);
    }
  });

  it("hasSnowLook: christmas and tet true, unknown false", () => {
    expect(hasSnowLook("christmas")).toBe(true);
    expect(hasSnowLook("tet")).toBe(true);
    for (const v of [null, undefined, "", "easter", 5]) expect(hasSnowLook(v)).toBe(false);
  });

  it("SNOW_OFF_QUERY is '(prefers-reduced-motion: reduce), (forced-colors: active)'", () => {
    expect(SNOW_OFF_QUERY).toBe("(prefers-reduced-motion: reduce), (forced-colors: active)");
  });
});

const TWO_PI = Math.PI * 2;
const BAND = { 2: [20, 35], 3: [33, 48], 4: [45, 60] } as const;

describe("falling blossoms model (SIM-256)", () => {
  it("snowCount with the Tết profile: 390x844 -> 15, 1440x900 -> 59, 1920x1080 -> 80 (cap), 3840x2160 -> 80, 0/negative/NaN -> 0", () => {
    const c = (w: number, h: number) => snowCount(w, h, TET_BLOSSOM.areaPerPiece, TET_BLOSSOM.max);
    expect(c(390, 844)).toBe(15);
    expect(c(1440, 900)).toBe(59);
    expect(c(1920, 1080)).toBe(80);
    expect(c(3840, 2160)).toBe(80);
    expect([c(0, 100), c(-5, 100), c(NaN, 100)]).toEqual([0, 0, 0]);
  });

  it("TET_BLOSSOM pins the OQ-332 numbers", () => {
    expect(TET_BLOSSOM.areaPerPiece).toBe(22_000);
    expect(TET_BLOSSOM.max).toBe(80);
    expect([SNOW_SPRITE_PX[2], SNOW_SPRITE_PX[3], SNOW_SPRITE_PX[4]]).toEqual([12, 16, 22]);
    expect(TET_BLOSSOM.swayPx).toEqual([8, 20]);
    expect(TET_BLOSSOM.swayHz).toEqual([0.12, 0.3]);
    expect(TET_BLOSSOM.turn).toEqual([0.2, 0.8]);
    expect(TET_BLOSSOM.weights).toEqual([0.3, 0.6]);
  });

  it("createPieces: count; kind, size, position, speed band, drift, sway and turn within bounds at both rng extremes", () => {
    for (const rng of [seq(0), seq(0.999999), seq(0.1, 0.5, 0.9, 0.3, 0.7)]) {
      const ps = createPieces(40, 200, 100, TET_BLOSSOM, rng);
      expect(ps).toHaveLength(40);
      for (const f of ps) {
        expect([0, 1, 2]).toContain(f.kind);
        expect([2, 3, 4]).toContain(f.size);
        expect(f.x).toBeGreaterThanOrEqual(0);
        expect(f.x).toBeLessThan(200);
        expect(f.y).toBeGreaterThanOrEqual(0);
        expect(f.y).toBeLessThan(100);
        const [lo, hi] = BAND[f.size];
        expect(f.vy).toBeGreaterThanOrEqual(lo);
        expect(f.vy).toBeLessThanOrEqual(hi);
        expect(Math.abs(f.vx)).toBeLessThanOrEqual(8);
        expect(f.swayAmp!).toBeGreaterThanOrEqual(8);
        expect(f.swayAmp!).toBeLessThanOrEqual(20);
        expect(f.swayHz!).toBeGreaterThanOrEqual(0.12);
        expect(f.swayHz!).toBeLessThanOrEqual(0.3);
        expect(Math.abs(f.vr!)).toBeGreaterThanOrEqual(0.2);
        expect(Math.abs(f.vr!)).toBeLessThanOrEqual(0.8);
        expect(f.rot!).toBeGreaterThanOrEqual(0);
        expect(f.rot!).toBeLessThan(TWO_PI);
        expect(f.phase!).toBeGreaterThanOrEqual(0);
        expect(f.phase!).toBeLessThan(TWO_PI);
      }
    }
  });

  it("createPiece kind weights: rng < 0.3 -> mai, < 0.6 -> dao, else petal", () => {
    const kind = (r: number) => createPiece(10, 10, TET_BLOSSOM, seq(r, 0.1)).kind;
    expect([kind(0.29), kind(0.3), kind(0.59), kind(0.6), kind(0.99)]).toEqual([0, 1, 1, 2, 2]);
  });

  it("stepFlakes on pieces: rot and phase advance and stay in [0,2pi); base x wraps; respawn at y = -px with one rng call", () => {
    const p = {
      x: 5,
      y: 10,
      size: 3,
      vy: 40,
      vx: 0,
      kind: 1,
      phase: 6.2,
      swayAmp: 10,
      swayHz: 0.3,
      rot: 0.05,
      vr: -0.8,
    } as Flake;
    const q = { ...p, vr: 0.8, rot: 6.28 } as Flake;
    const fl = [p, q];
    for (let i = 0; i < 2000; i++) {
      stepFlakes(fl, 1 / 30, 100, 100, seq(0.4));
      for (const f of fl) {
        expect(f.rot!).toBeGreaterThanOrEqual(0);
        expect(f.rot!).toBeLessThan(TWO_PI);
        expect(f.phase!).toBeGreaterThanOrEqual(0);
        expect(f.phase!).toBeLessThan(TWO_PI);
        expect(f.x).toBeGreaterThanOrEqual(0);
        expect(f.x).toBeLessThan(100);
      }
    }
    let calls = 0;
    const r = { ...p, y: 99.9 } as Flake;
    stepFlakes([r], 1, 100, 100, () => (calls++, 0.5));
    expect(r.y).toBe(-SNOW_SPRITE_PX[3]);
    expect(calls).toBe(1);
  });

  it("stepFlakes on Christmas flakes adds no fields", () => {
    const fl = createFlakes(10, 100, 100, seq(0.3, 0.6));
    for (let i = 0; i < 100; i++) stepFlakes(fl, 1 / 30, 100, 100, seq(0.5));
    for (const f of fl) expect(Object.keys(f).sort()).toEqual(["size", "vx", "vy", "x", "y"]);
  });

  it("resizeFlakes with the Tết profile: grows to 80 with pieces, shrinks to 15, never above 80", () => {
    const fl = createPieces(5, 390, 844, TET_BLOSSOM, seq(0.3));
    resizeFlakes(fl, 3840, 2160, seq(0.5), TET_BLOSSOM);
    expect(fl).toHaveLength(80);
    expect(fl.every((f) => f.kind !== undefined)).toBe(true);
    resizeFlakes(fl, 390, 844, seq(0.5), TET_BLOSSOM);
    expect(fl).toHaveLength(15);
  });

  it("drawPieces: clearRect once; per piece setTransform then drawImage centred; alpha by size; transform and alpha reset", () => {
    const { ctx, calls } = fakeCtx();
    const look = snowLook("tet", "light")!;
    const img = {} as CanvasImageSource;
    const f: Flake = {
      x: 10,
      y: 20,
      size: 4,
      vy: 0,
      vx: 0,
      kind: 0,
      phase: Math.PI / 2,
      swayAmp: 10,
      swayHz: 0.2,
      rot: 0,
      vr: 0.2,
    };
    drawPieces(ctx, [f], 100, 100, look, [img, img, img]);
    const px = SNOW_SPRITE_PX[4];
    expect(calls).toEqual([
      "clear",
      `tf|1,0,0,1,${10 + px / 2 + 10},${20 + px / 2}`,
      `img@${look.alpha[2]}|${-px / 2},${-px / 2},${px},${px}`,
      "tf|1,0,0,1,0,0",
    ]);
    expect(ctx.globalAlpha).toBe(1);
  });

  it("drawPieces without ctx.setTransform: unrotated drawImage at rounded (x + sway, y)", () => {
    const { ctx, calls } = fakeCtx();
    delete ctx.setTransform;
    const look = snowLook("tet", "dark")!;
    const f: Flake = {
      x: 10,
      y: 20.4,
      size: 2,
      vy: 0,
      vx: 0,
      kind: 1,
      phase: Math.PI / 2,
      swayAmp: 10,
      swayHz: 0.2,
      rot: 1,
      vr: 0.2,
    };
    drawPieces(ctx, [f], 100, 100, look, [{}, {}, {}] as CanvasImageSource[]);
    expect(calls).toEqual(["clear", `img@${look.alpha[0]}|20,20,12,12`]);
  });

  it("snowLook tet dark/light: blossom profile with the three /seasons/tet URLs, no sprite, alpha 0.7..0.9 increasing", () => {
    for (const t of ["dark", "light"]) {
      const l = snowLook("tet", t)!;
      expect(l.blossom).toBe(TET_BLOSSOM);
      expect(l.blossom!.sprites).toEqual([
        "/seasons/tet/mai.svg",
        "/seasons/tet/dao.svg",
        "/seasons/tet/petal.svg",
      ]);
      expect(l.sprite).toBeNull();
      expect([...l.alpha]).toEqual([0.7, 0.8, 0.9]);
    }
  });
});
