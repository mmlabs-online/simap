import { clockFrom, serverNowMs, type ServerClock } from "@/lib/lottery/clock";
import type { LotteryStateDto } from "@/lib/lottery/types";
import type { LotteryApi } from "./lottery-api";

/** One state read with the clock it was read on. */
export type LotterySnapshot = { state: LotteryStateDto; clock: ServerClock };

/** The re-read period while the signal stream is down and the tab is visible (every GET may settle a due draw). */
export const LOTTERY_POLL_MS = 15_000;
/** A boundary re-read waits this long past the boundary, so the server has settled by then. */
export const BOUNDARY_MARGIN_MS = 1000;
/** While a settle is running, read again after this long, at most `SETTLE_RETRIES` times in a row. */
export const SETTLE_RETRY_MS = 2000;
export const SETTLE_RETRIES = 3;

/**
 * One SiLoteri state reader (GAM-02, GAM-05). Coalesces reads (one in flight plus one follow-up), re-reads just after
 * the next sales close or draw time so a settle shows on time, retries while a settle is running, and polls only while
 * the stream is down and the tab visible. A hidden tab makes no timed read and reads once when shown again.
 */
export function createLotterySync(o: {
  api: Pick<LotteryApi, "state">;
  perfNow: () => number;
  isVisible: () => boolean;
  onState: (snapshot: LotterySnapshot) => void;
  onError: (code: string) => void;
}) {
  let active = false;
  let live = false;
  let loading = false;
  let again = false;
  let generation = 0;
  let settleTries = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let poll: ReturnType<typeof setInterval> | null = null;

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const clearPoll = () => {
    if (poll !== null) clearInterval(poll);
    poll = null;
  };
  const syncPoll = () => {
    clearPoll();
    if (active && !live) {
      poll = setInterval(() => {
        if (o.isVisible()) refresh();
      }, LOTTERY_POLL_MS);
    }
  };

  function schedule(snap: LotterySnapshot, nowPerf: number) {
    clearTimer();
    const { state, clock } = snap;
    let delay: number;
    if (state.settling) {
      if (settleTries >= SETTLE_RETRIES) return;
      settleTries += 1;
      delay = SETTLE_RETRY_MS;
    } else {
      settleTries = 0;
      const now = serverNowMs(clock, nowPerf);
      let next = Number.POSITIVE_INFINITY;
      for (const d of [state.closing, state.selling]) {
        if (!d) continue;
        for (const iso of [d.salesCloseAt, d.drawAt]) {
          const t = Date.parse(iso);
          if (t > now && t < next) next = t;
        }
      }
      if (next === Number.POSITIVE_INFINITY) return;
      delay = next - now + BOUNDARY_MARGIN_MS;
    }
    timer = setTimeout(() => {
      timer = null;
      // A hidden tab skips the timed read; `visible()` reads when it is shown again.
      if (o.isVisible()) refresh();
    }, delay);
  }

  function refresh() {
    if (!active) return;
    if (loading) {
      again = true;
      return;
    }
    loading = true;
    const gen = generation;
    void o.api.state().then((r) => {
      if (gen !== generation) return;
      loading = false;
      const clock = r.ok
        ? clockFrom({
            serverNow: r.value.state.serverNow,
            sentAtPerf: r.value.sentAtPerf,
            receivedAtPerf: r.value.receivedAtPerf,
          })
        : null;
      if (r.ok && clock) {
        const snap = { state: r.value.state, clock };
        schedule(snap, r.value.receivedAtPerf);
        o.onState(snap);
      } else {
        o.onError(r.ok ? "internal" : r.code);
      }
      if (again) {
        again = false;
        refresh();
      }
    });
  }

  return {
    /** Starts reading (the shown room has the kiosk). */
    start() {
      if (active) return;
      active = true;
      syncPoll();
      refresh();
    },
    /** Stops: timers cleared, a late answer dropped. */
    stop() {
      active = false;
      generation += 1;
      loading = false;
      again = false;
      settleTries = 0;
      clearTimer();
      clearPoll();
    },
    refresh,
    /** The tab became visible: read once. */
    visible() {
      refresh();
    },
    /** While the stream is down and the tab visible, read every 15 s; while live, never. */
    setLive(next: boolean) {
      live = next;
      syncPoll();
    },
    dispose() {
      this.stop();
    },
  };
}
