import {
  advanceClock,
  createFlakes,
  drawFlakes,
  resizeFlakes,
  snowCount,
  SNOW_STEP_MS,
  stepFlakes,
  type Flake,
  type Rng,
  type SnowCtx,
  type SnowLook,
  type SnowSprite,
} from "@/lib/snow";

export type SnowLoopDeps = {
  canvas: { width: number; height: number };
  ctx: SnowCtx;
  raf: (cb: (t: number) => void) => number;
  caf: (id: number) => void;
  rng: Rng;
  look: () => SnowLook | null;
  /** The look's flake image once loaded, else null (squares are drawn meanwhile). */
  sprite?: (look: SnowLook) => SnowSprite | null;
};

/** rAF loop at a fixed 30 fps step. No timers; hidden tab: no frame is requested. DOM is injected for tests. */
export function createSnowLoop(deps: SnowLoopDeps) {
  const { canvas, ctx, raf, caf, rng, look, sprite } = deps;
  let w = 0;
  let h = 0;
  let flakes: Flake[] = [];
  let pending: { w: number; h: number } | null = null;
  let id: number | null = null;
  let last: number | null = null;
  let acc = 0;
  let visible = true;
  let stopped = false;

  const request = () => {
    if (id === null && !stopped && visible) id = raf(frame);
  };

  function frame(t: number) {
    if (stopped) return;
    id = null;
    if (pending) {
      const p = pending;
      pending = null;
      if (Math.abs(p.w - w) > 1 || Math.abs(p.h - h) > 1) {
        w = p.w;
        h = p.h;
        canvas.width = w;
        canvas.height = h;
        resizeFlakes(flakes, w, h, rng);
      }
    }
    if (last === null) last = t;
    else {
      const c = advanceClock(acc, t - last);
      last = t;
      acc = c.acc;
      for (let i = 0; i < c.steps; i++) stepFlakes(flakes, SNOW_STEP_MS / 1000, w, h, rng);
      if (c.steps > 0) {
        const l = look();
        if (l) drawFlakes(ctx, flakes, w, h, l, sprite?.(l) ?? null);
        else ctx.clearRect(0, 0, w, h);
      }
    }
    request();
  }

  return {
    start(width: number, height: number, isVisible: boolean) {
      w = width;
      h = height;
      canvas.width = w;
      canvas.height = h;
      flakes = createFlakes(snowCount(w, h), w, h, rng);
      visible = isVisible;
      request();
    },
    setVisible(v: boolean) {
      visible = v;
      if (!v) {
        if (id !== null) caf(id);
        id = null;
        last = null;
        acc = 0;
      } else request();
    },
    resize(width: number, height: number) {
      pending = { w: width, h: height };
    },
    stop() {
      stopped = true;
      if (id !== null) caf(id);
      id = null;
    },
  };
}
