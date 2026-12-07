import { SEASONS, type Season } from "./season";

/** SHL-06 snowfall model (OQ-129..131, OQ-134): pure flake state, clock, looks and draw; no DOM. */
export const SNOW_AREA_PER_FLAKE = 15_000;
export const SNOW_MAX = 120;
export const SNOW_STEP_MS = 1000 / 30;
export const SNOW_MAX_ELAPSED_MS = 100;
/** Snow z-index: the app's z scale is documented above AppShellView; a drift test guards it. */
export const SNOW_Z = 25;
export const SNOW_OFF_QUERY = "(prefers-reduced-motion: reduce), (forced-colors: active)";

export type Flake = { x: number; y: number; size: 2 | 3 | 4; vy: number; vx: number };
export type Rng = () => number;

export function snowCount(w: number, h: number): number {
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return 0;
  return Math.min(SNOW_MAX, Math.round((w * h) / SNOW_AREA_PER_FLAKE));
}

const SPEED: Record<2 | 3 | 4, readonly [number, number]> = {
  2: [20, 35],
  3: [33, 48],
  4: [45, 60],
};
const DRIFT_MAX = 8;

export function createFlake(w: number, h: number, rng: Rng, y?: number): Flake {
  const r = rng();
  const size = r < 0.5 ? 2 : r < 0.85 ? 3 : 4;
  const [lo, hi] = SPEED[size];
  return {
    x: rng() * w,
    y: y ?? rng() * h,
    size,
    vy: lo + rng() * (hi - lo),
    vx: (rng() * 2 - 1) * DRIFT_MAX,
  };
}

export function createFlakes(count: number, w: number, h: number, rng: Rng): Flake[] {
  return Array.from({ length: count }, () => createFlake(w, h, rng));
}

const wrapX = (x: number, w: number) => (w > 0 ? ((x % w) + w) % w : 0);

/** In place; dt in seconds. */
export function stepFlakes(flakes: Flake[], dt: number, w: number, h: number, rng: Rng): void {
  for (const f of flakes) {
    f.y += f.vy * dt;
    f.x += f.vx * dt;
    if (f.y > h) {
      f.y = -f.size;
      f.x = rng() * w;
    }
    f.x = wrapX(f.x, w);
  }
}

/** In place: add or drop flakes to the target count for the new size. */
export function resizeFlakes(flakes: Flake[], w: number, h: number, rng: Rng): void {
  const target = snowCount(w, h);
  if (flakes.length > target) flakes.length = target;
  while (flakes.length < target) flakes.push(createFlake(w, h, rng));
  for (const f of flakes) f.x = wrapX(f.x, w);
}

/** Fixed-step clock: at most 30 steps per second, elapsed clamped so a long gap never fast-forwards. */
export function advanceClock(acc: number, elapsedMs: number): { steps: number; acc: number } {
  const total = acc + Math.min(Math.max(elapsedMs, 0), SNOW_MAX_ELAPSED_MS);
  const steps = Math.floor(total / SNOW_STEP_MS);
  return { steps, acc: total - steps * SNOW_STEP_MS };
}

/** Colour per flake size (2, 3, 4 px); `edge` is a 1 px outline drawn outside the flake (light mode). */
export type SnowLook = { flake: readonly [string, string, string]; edge: string | null };

const WHITE = ["rgba(255,255,255,0.6)", "rgba(255,255,255,0.7)", "rgba(255,255,255,0.8)"] as const;
export const SNOW_LOOKS: Partial<Record<Season, { dark: SnowLook; light: SnowLook }>> = {
  christmas: {
    dark: { flake: WHITE, edge: null },
    light: { flake: WHITE, edge: "rgba(100,116,139,0.45)" },
  },
};

export function snowLook(season: unknown, theme: unknown): SnowLook | null {
  const looks = SEASONS.some((s) => s.key === season) ? SNOW_LOOKS[season as Season] : undefined;
  if (!looks) return null;
  return theme === "dark" ? looks.dark : theme === "light" ? looks.light : null;
}

export type SnowCtx = {
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
};

export function drawFlakes(
  ctx: SnowCtx,
  flakes: readonly Flake[],
  w: number,
  h: number,
  look: SnowLook,
): void {
  ctx.clearRect(0, 0, w, h);
  if (look.edge) {
    ctx.fillStyle = look.edge;
    for (const f of flakes) {
      const x = Math.round(f.x);
      const y = Math.round(f.y);
      const s = f.size;
      ctx.fillRect(x - 1, y - 1, s + 2, 1);
      ctx.fillRect(x - 1, y + s, s + 2, 1);
      ctx.fillRect(x - 1, y, 1, s);
      ctx.fillRect(x + s, y, 1, s);
    }
  }
  for (const size of [2, 3, 4] as const) {
    ctx.fillStyle = look.flake[size - 2]!;
    for (const f of flakes)
      if (f.size === size) ctx.fillRect(Math.round(f.x), Math.round(f.y), size, size);
  }
}
