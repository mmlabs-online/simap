import { SEASONS, type Season } from "./season";

/** SHL-06 snowfall model (OQ-129..131, OQ-134): pure flake state, clock, looks and draw; no DOM. */
export const SNOW_AREA_PER_FLAKE = 15_000;
export const SNOW_MAX = 120;
export const SNOW_STEP_MS = 1000 / 30;
export const SNOW_MAX_ELAPSED_MS = 100;
/** Snow z-index: the app's z scale is documented above AppShellView; a drift test guards it. */
export const SNOW_Z = 25;
export const SNOW_OFF_QUERY = "(prefers-reduced-motion: reduce), (forced-colors: active)";

/**
 * A flake; a blossom piece (SIM-256) also has `kind` (image index), a sway (`phase` advances at `swayHz`, side to side
 * by `swayAmp` px) and a turn (`rot` advances at `vr` rad/s). Christmas flakes never get these fields.
 */
export type Flake = {
  x: number;
  y: number;
  size: 2 | 3 | 4;
  vy: number;
  vx: number;
  kind?: 0 | 1 | 2;
  phase?: number;
  swayAmp?: number;
  swayHz?: number;
  rot?: number;
  vr?: number;
};
/** Drawn width and height in CSS px of the season's flake image for each size class. */
export const SNOW_SPRITE_PX: Record<2 | 3 | 4, number> = { 2: 12, 3: 16, 4: 22 };
export type Rng = () => number;

export function snowCount(
  w: number,
  h: number,
  areaPerPiece: number = SNOW_AREA_PER_FLAKE,
  max: number = SNOW_MAX,
): number {
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return 0;
  return Math.min(max, Math.round((w * h) / areaPerPiece));
}

/**
 * Falling blossoms (SHL-07, OQ-332): three images (mai, đào, loose petal), picked by the cumulative `weights`
 * (mai below the first, đào below the second, else petal); sway in px at `swayHz` Hz; turn in rad/s.
 */
export type BlossomProfile = {
  sprites: readonly [string, string, string];
  weights: readonly [number, number];
  areaPerPiece: number;
  max: number;
  swayPx: readonly [number, number];
  swayHz: readonly [number, number];
  turn: readonly [number, number];
};
export const TET_BLOSSOM: BlossomProfile = {
  sprites: ["/seasons/tet/mai.svg", "/seasons/tet/dao.svg", "/seasons/tet/petal.svg"],
  weights: [0.3, 0.6],
  areaPerPiece: 22_000,
  max: 80,
  swayPx: [8, 20],
  swayHz: [0.12, 0.3],
  turn: [0.2, 0.8],
};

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

const TWO_PI = Math.PI * 2;

export function createPiece(w: number, h: number, p: BlossomProfile, rng: Rng, y?: number): Flake {
  const k = rng();
  const kind = k < p.weights[0] ? 0 : k < p.weights[1] ? 1 : 2;
  const r = rng();
  const size = r < 0.5 ? 2 : r < 0.85 ? 3 : 4;
  const [lo, hi] = SPEED[size];
  const x = rng() * w;
  const py = y ?? rng() * h;
  const vy = lo + rng() * (hi - lo);
  const vx = (rng() * 2 - 1) * DRIFT_MAX;
  const phase = rng() * TWO_PI;
  const swayAmp = p.swayPx[0] + rng() * (p.swayPx[1] - p.swayPx[0]);
  const swayHz = p.swayHz[0] + rng() * (p.swayHz[1] - p.swayHz[0]);
  const turn = p.turn[0] + rng() * (p.turn[1] - p.turn[0]);
  const vr = rng() < 0.5 ? -turn : turn;
  const rot = rng() * TWO_PI;
  return { x, y: py, size, vy, vx, kind, phase, swayAmp, swayHz, rot, vr };
}

export function createPieces(count: number, w: number, h: number, p: BlossomProfile, rng: Rng) {
  return Array.from({ length: count }, () => createPiece(w, h, p, rng));
}

/** The initial flakes for a look: Christmas flakes without a blossom profile, else blossom pieces. */
export function seedPieces(p: BlossomProfile | null, w: number, h: number, rng: Rng): Flake[] {
  return p
    ? createPieces(snowCount(w, h, p.areaPerPiece, p.max), w, h, p, rng)
    : createFlakes(snowCount(w, h), w, h, rng);
}

const wrapX = (x: number, w: number) => (w > 0 ? ((x % w) + w) % w : 0);

/** In place; dt in seconds. */
export function stepFlakes(flakes: Flake[], dt: number, w: number, h: number, rng: Rng): void {
  for (const f of flakes) {
    f.y += f.vy * dt;
    f.x += f.vx * dt;
    if (f.y > h) {
      f.y = -SNOW_SPRITE_PX[f.size];
      f.x = rng() * w;
    }
    f.x = wrapX(f.x, w);
    if (f.vr !== undefined) {
      f.rot = ((((f.rot ?? 0) + f.vr * dt) % TWO_PI) + TWO_PI) % TWO_PI;
      f.phase = ((((f.phase ?? 0) + TWO_PI * (f.swayHz ?? 0) * dt) % TWO_PI) + TWO_PI) % TWO_PI;
    }
  }
}

/** In place: add or drop flakes (or blossom pieces, with a profile) to the target count for the new size. */
export function resizeFlakes(
  flakes: Flake[],
  w: number,
  h: number,
  rng: Rng,
  p?: BlossomProfile,
): void {
  const target = p ? snowCount(w, h, p.areaPerPiece, p.max) : snowCount(w, h);
  if (flakes.length > target) flakes.length = target;
  while (flakes.length < target)
    flakes.push(p ? createPiece(w, h, p, rng) : createFlake(w, h, rng));
  for (const f of flakes) f.x = wrapX(f.x, w);
}

/** Fixed-step clock: at most 30 steps per second, elapsed clamped so a long gap never fast-forwards. */
export function advanceClock(acc: number, elapsedMs: number): { steps: number; acc: number } {
  const total = acc + Math.min(Math.max(elapsedMs, 0), SNOW_MAX_ELAPSED_MS);
  const steps = Math.floor(total / SNOW_STEP_MS);
  return { steps, acc: total - steps * SNOW_STEP_MS };
}

/**
 * Colour per flake size (2, 3, 4 px squares, drawn until the image loads); `edge` is a 1 px outline drawn outside a
 * square (light mode). `sprite` is the flake image (public path), drawn at SNOW_SPRITE_PX with `alpha` per size.
 */
export type SnowLook = {
  flake: readonly [string, string, string];
  edge: string | null;
  sprite: string | null;
  alpha: readonly [number, number, number];
  /** Falling blossoms: the pieces' images, density, sway and turn; squares (`flake`) are drawn until they load. */
  blossom?: BlossomProfile;
};

const TEAL = ["rgba(95,211,202,0.6)", "rgba(95,211,202,0.7)", "rgba(95,211,202,0.8)"] as const;
const ALPHA = [0.6, 0.7, 0.8] as const;
const CHRISTMAS_FLAKE = "/seasons/christmas/snowflake.svg";
const TET_FLAKE = [
  "rgba(247,198,28,0.8)",
  "rgba(246,165,189,0.8)",
  "rgba(212,87,125,0.8)",
] as const;
const TET_ALPHA = [0.7, 0.8, 0.9] as const;
const TET_LOOK: SnowLook = {
  flake: TET_FLAKE,
  edge: null,
  sprite: null,
  alpha: TET_ALPHA,
  blossom: TET_BLOSSOM,
};
export const SNOW_LOOKS: Partial<Record<Season, { dark: SnowLook; light: SnowLook }>> = {
  christmas: {
    dark: { flake: TEAL, edge: null, sprite: CHRISTMAS_FLAKE, alpha: ALPHA },
    light: { flake: TEAL, edge: null, sprite: CHRISTMAS_FLAKE, alpha: ALPHA },
  },
  tet: { dark: TET_LOOK, light: TET_LOOK },
};

/** Whether a season has a snow look (Christmas snow, Tết blossoms); the snow gate stays off for the others. */
export function hasSnowLook(season: unknown): boolean {
  return SEASONS.some((s) => s.key === season) && SNOW_LOOKS[season as Season] !== undefined;
}

export function snowLook(season: unknown, theme: unknown): SnowLook | null {
  const looks = SEASONS.some((s) => s.key === season) ? SNOW_LOOKS[season as Season] : undefined;
  if (!looks) return null;
  return theme === "dark" ? looks.dark : theme === "light" ? looks.light : null;
}

/** A loaded flake image (an HTMLImageElement in the browser). */
export type SnowSprite = CanvasImageSource;

export type SnowCtx = {
  fillStyle: string | CanvasGradient | CanvasPattern;
  globalAlpha: number;
  drawImage(img: SnowSprite, x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  setTransform?(a: number, b: number, c: number, d: number, e: number, f: number): void;
};

export function drawFlakes(
  ctx: SnowCtx,
  flakes: readonly Flake[],
  w: number,
  h: number,
  look: SnowLook,
  sprite: SnowSprite | null = null,
): void {
  ctx.clearRect(0, 0, w, h);
  if (sprite) {
    for (const size of [2, 3, 4] as const) {
      ctx.globalAlpha = look.alpha[size - 2]!;
      const px = SNOW_SPRITE_PX[size];
      for (const f of flakes)
        if (f.size === size) ctx.drawImage(sprite, Math.round(f.x), Math.round(f.y), px, px);
    }
    ctx.globalAlpha = 1;
    return;
  }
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

/** Draws blossom pieces (`images` by kind), each turned about its centre and swayed; resets the transform and alpha. */
export function drawPieces(
  ctx: SnowCtx,
  flakes: readonly Flake[],
  w: number,
  h: number,
  look: SnowLook,
  images: readonly SnowSprite[],
): void {
  ctx.clearRect(0, 0, w, h);
  for (const size of [2, 3, 4] as const) {
    ctx.globalAlpha = look.alpha[size - 2]!;
    const px = SNOW_SPRITE_PX[size];
    for (const f of flakes) {
      if (f.size !== size) continue;
      const img = images[f.kind ?? 0]!;
      const sway = (f.swayAmp ?? 0) * Math.sin(f.phase ?? 0);
      if (ctx.setTransform) {
        const cos = Math.cos(f.rot ?? 0);
        const sin = Math.sin(f.rot ?? 0);
        ctx.setTransform(cos, sin, -sin, cos, f.x + px / 2 + sway, f.y + px / 2);
        ctx.drawImage(img, -px / 2, -px / 2, px, px);
      } else ctx.drawImage(img, Math.round(f.x + sway), Math.round(f.y), px, px);
    }
  }
  ctx.setTransform?.(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
}
