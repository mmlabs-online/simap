/** Presence polling (D76): every 30-60 s, paused while the tab is hidden. Pure; timers, clock and visibility are injected. */
export const POLL_BASE_MS = 45_000;
export const POLL_FAILURE_MS = 60_000;
/** Consecutive failed loads before the view shows a stale notice. */
export const STALE_AFTER = 2;

/** While the room event stream is up (D93) polling is only a safety net: every 3 min. */
export const SAFETY_NET_MS = 180_000;

/** Wait before the next load: none while hidden, 45 s normally, 60 s after a failure (always inside 30-60 s). */
export function nextPollDelay(visible: boolean, failures: number): number | null {
  if (!visible) return null;
  return failures > 0 ? POLL_FAILURE_MS : POLL_BASE_MS;
}

/** `nextPollDelay`, or the 3-min safety net while the event stream is live. */
export function livePollDelay(live: boolean, visible: boolean, failures: number): number | null {
  if (!visible) return null;
  return live ? SAFETY_NET_MS : nextPollDelay(true, failures);
}

export type PollerDeps = {
  /** Resolves true when the load worked. */
  load: () => Promise<boolean>;
  isVisible: () => boolean;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  onStale: (stale: boolean) => void;
  /** Wait before the next load (null = paused); default `nextPollDelay`. Chat polls faster (SIM-082). */
  delay?: (visible: boolean, failures: number) => number | null;
};

/** setTimeout chain with one load in flight. `start` only schedules: the first load is the caller's. */
export function createPoller(deps: PollerDeps) {
  let timer: unknown = null;
  let failures = 0;
  let lastRun = deps.now();
  let inFlight: Promise<void> | null = null;
  let disposed = false;
  let stale = false;
  let dirty = false;

  const clear = () => {
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  };
  const schedule = (delay: number | null) => {
    clear();
    if (disposed || delay === null) return;
    timer = deps.setTimer(() => {
      timer = null;
      void run();
    }, delay);
  };
  const delayOf = deps.delay ?? nextPollDelay;
  const scheduleNormal = () => schedule(delayOf(deps.isVisible(), failures));
  const run = (): Promise<void> => {
    if (inFlight) return inFlight;
    clear();
    lastRun = deps.now();
    inFlight = deps
      .load()
      .catch(() => false)
      .then((ok) => {
        inFlight = null;
        if (disposed) return;
        failures = ok ? 0 : failures + 1;
        const next = failures >= STALE_AFTER;
        if (next !== stale) {
          stale = next;
          deps.onStale(next);
        }
        if (dirty) {
          // A refresh was asked for during this load (a stream signal): its data may be older than the signal.
          dirty = false;
          void run();
          return;
        }
        scheduleNormal();
      });
    return inFlight;
  };

  /** Waits the remainder of the current delay (run now when due); no-op while hidden, disposed or loading. */
  const reschedule = () => {
    if (disposed || !deps.isVisible() || inFlight) return;
    const wait = delayOf(true, failures) ?? POLL_BASE_MS;
    const left = wait - (deps.now() - lastRun);
    if (left <= 0) void run();
    else schedule(left);
  };

  return {
    start: scheduleNormal,
    /** Call on `visibilitychange`: hidden stops the timer; visible loads at once when due, else waits the remainder. */
    visibilityChanged: () => {
      if (disposed) return;
      if (!deps.isVisible()) {
        clear();
        return;
      }
      reschedule();
    },
    /** Call when the delay changed (the event stream went live or down): re-times the next load. */
    reschedule,
    /** Loads now and restarts the wait. During a load it runs exactly one more load after it, so a signal is never lost. */
    refreshNow: () => {
      if (inFlight) {
        dirty = true;
        return inFlight;
      }
      return run();
    },
    dispose: () => {
      disposed = true;
      clear();
    },
  };
}
