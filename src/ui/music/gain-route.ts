/** The slice of Web Audio the route uses, so tests pass fakes. */
export type GainNodeLike = {
  gain: { value: number; setTargetAtTime(v: number, t: number, tau: number): unknown };
  connect(dest: unknown): unknown;
  disconnect(): void;
};
export type ContextLike = {
  state: string;
  currentTime: number;
  destination: unknown;
  resume(): Promise<void>;
  createGain(): GainNodeLike;
  createMediaElementSource(el: HTMLAudioElement): { connect(dest: unknown): unknown };
};

/** Smoothing time constant of a gain change, in seconds. */
export const GAIN_TAU_S = 0.15;

let shared: ContextLike | null = null;

/**
 * The one AudioContext of the page (never closed; browsers cap how many may exist). Created only on request, so
 * nothing is built at module load. Null when the browser has none.
 */
export function sharedAudioContext(create: boolean): ContextLike | null {
  if (shared || !create) return shared;
  try {
    const w = window as unknown as {
      AudioContext?: new () => ContextLike;
      webkitAudioContext?: new () => ContextLike;
    };
    const C = w.AudioContext ?? w.webkitAudioContext;
    shared = C ? new C() : null;
  } catch {
    shared = null;
  }
  return shared;
}

/**
 * Routes an audio element through a GainNode (iOS ignores `el.volume`). The graph is built once per element, only
 * from a context resumed in a gesture or already running; otherwise the gain falls back to `el.volume`.
 */
export function createGainRoute(
  el: HTMLAudioElement,
  getContext: (create: boolean) => ContextLike | null,
) {
  let gain = 1;
  let route: { ctx: ContextLike; node: GainNodeLike } | null = null;
  let tried = false;

  const resumeCtx = (c: ContextLike) => {
    try {
      void c.resume().catch(() => {});
    } catch {
      // best effort
    }
  };
  const build = (c: ContextLike) => {
    if (route || tried) return;
    tried = true;
    try {
      const node = c.createGain();
      node.gain.value = gain;
      c.createMediaElementSource(el).connect(node);
      node.connect(c.destination);
      el.volume = 1;
      route = { ctx: c, node };
    } catch {
      route = null;
    }
  };
  const ensureRunning = () => {
    if (route) {
      if (route.ctx.state !== "running") resumeCtx(route.ctx);
      return;
    }
    const c = getContext(false);
    if (c?.state === "running") build(c);
  };

  return {
    /** Call synchronously inside a click or key handler. */
    resume() {
      const c = getContext(true);
      if (!c) return;
      resumeCtx(c);
      build(c);
    },
    ensureRunning,
    setGain(g: number) {
      gain = g;
      ensureRunning();
      if (route) route.node.gain.setTargetAtTime(g, route.ctx.currentTime, GAIN_TAU_S);
      else el.volume = g;
    },
    /** Disconnect this element's node; the shared context stays open. */
    detach() {
      try {
        route?.node.disconnect();
      } catch {
        // already disconnected
      }
      route = null;
    },
  };
}
