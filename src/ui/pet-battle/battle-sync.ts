import { clockFrom, serverNowMs, type ServerClock } from "@/lib/lottery/clock";
import type { BattleAnswer } from "@/lib/pet-battle/view";
import type { BattleResult, Timed } from "./battle-api";

/** A read that has not answered after this long is aborted, so it cannot stall a round. */
export const READ_TIMEOUT_MS = 4000;
/** Read again after these delays while the boundary has passed but the answer still shows it, or after a failed read. */
export const RETRY_MS = [500, 1000, 2000] as const;

/**
 * One battle reader (GAM-11 *Updates*): one read in flight plus one follow-up, a re-read just after the next boundary
 * of the match, an interval poll only while asked for and the tab visible.
 */
export function createBattleSync<T extends { serverNow: string }>(o: {
  read: (signal: AbortSignal) => Promise<BattleResult<T>>;
  /** The server instant (ms) at which the value changes by itself, or null. */
  wakeAt: (value: T) => number | null;
  /** How long past that instant to read. */
  margin: number;
  perfNow: () => number;
  isVisible: () => boolean;
  /** `readNo` numbers the reads in the order they were sent. */
  onValue: (value: T, clock: ServerClock, readNo: number) => void;
  onError: (code: string) => void;
}) {
  let active = false;
  let loading = false;
  let again = false;
  let generation = 0;
  let sent = 0;
  let tries = 0;
  let pollMs: number | null = null;
  let last: { value: T; clock: ServerClock } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let poll: ReturnType<typeof setInterval> | null = null;
  let abort: AbortController | null = null;

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const syncPoll = () => {
    if (poll !== null) clearInterval(poll);
    poll = null;
    if (active && pollMs !== null) {
      poll = setInterval(() => {
        if (o.isVisible()) refresh();
      }, pollMs);
    }
  };

  function after(delay: number) {
    timer = setTimeout(() => {
      timer = null;
      // A hidden tab skips the timed read; `visible()` reads when it is shown again.
      if (o.isVisible()) refresh();
    }, delay);
  }

  function schedule(failed: boolean) {
    clearTimer();
    const at = last ? o.wakeAt(last.value) : null;
    const now = last ? serverNowMs(last.clock, o.perfNow()) : 0;
    if (failed || (at !== null && at <= now)) {
      if (tries < RETRY_MS.length) return after(RETRY_MS[tries++]!);
      if (!failed) return;
    } else {
      tries = 0;
    }
    if (at !== null && at > now) after(at - now + o.margin);
  }

  /** Returns the number of the first read sent from now on: one in flight already is older than that. */
  function refresh(): number {
    const next = sent + 1;
    if (!active) return next;
    if (loading) {
      again = true;
      return next;
    }
    loading = true;
    const readNo = ++sent;
    const gen = generation;
    const controller = new AbortController();
    abort = controller;
    let settled = false;
    const done = (r: BattleResult<T>) => {
      if (settled || gen !== generation) return;
      settled = true;
      if (timeout !== null) clearTimeout(timeout);
      loading = false;
      const clock = r.ok
        ? clockFrom({
            serverNow: r.value.value.serverNow,
            sentAtPerf: r.value.sentAtPerf,
            receivedAtPerf: r.value.receivedAtPerf,
          })
        : null;
      if (r.ok && clock) {
        last = { value: r.value.value, clock };
        schedule(false);
        o.onValue(r.value.value, clock, readNo);
      } else {
        schedule(true);
        o.onError(r.ok ? "internal" : r.code);
      }
      if (again) {
        again = false;
        refresh();
      }
    };
    timeout = setTimeout(() => {
      controller.abort();
      done({ ok: false, code: "unavailable", status: null });
    }, READ_TIMEOUT_MS);
    void o.read(controller.signal).then(done);
    return next;
  }

  return {
    start() {
      if (active) return;
      active = true;
      tries = 0;
      syncPoll();
      refresh();
    },
    /** Timers cleared, the read aborted and a late answer dropped. */
    stop() {
      active = false;
      generation += 1;
      loading = false;
      again = false;
      last = null;
      abort?.abort();
      clearTimer();
      if (timeout !== null) clearTimeout(timeout);
      syncPoll();
    },
    refresh,
    /** The tab became visible: read once. */
    visible() {
      refresh();
    },
    /** null = no interval poll. */
    setPoll(ms: number | null) {
      if (ms === pollMs) return;
      pollMs = ms;
      syncPoll();
    },
  };
}

export type BattleSync = ReturnType<typeof createBattleSync>;

/** While the stream cannot tell a fighter (down, or the battle is in another room). */
export const FIGHTER_POLL_MS = 2000;

/** The own read's interval poll; null = none. */
export function ownPollMs(i: {
  /** The signal stream of the shown room is up. */
  live: boolean;
  /** The shown room. */
  roomId: string | null;
  /** The room of the own live battle, or null without one. */
  battleRoomId: string | null;
  stakeSheet: boolean;
}): number | null {
  // A failing first read is not polled: it has its own retries.
  if (i.battleRoomId === null && !i.stakeSheet) return null;
  return i.live && (i.battleRoomId === null || i.battleRoomId === i.roomId)
    ? null
    : FIGHTER_POLL_MS;
}

/** Asks how a battle ended, once it has left the own read; a failed read is retried a few times. */
export function createEndReader(o: {
  read: (id: string) => Promise<BattleResult<BattleAnswer>>;
  /** The battle is still the followed one and still live. */
  stillLive: (id: string) => boolean;
  onAnswer: (answer: Timed<BattleAnswer>) => void;
}) {
  const asking = new Set<string>();
  const ask = async (id: string, tries: number): Promise<void> => {
    const r = await o.read(id);
    if (r.ok) o.onAnswer(r.value);
    else if (tries < RETRY_MS.length) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS[tries]));
      if (o.stillLive(id)) return ask(id, tries + 1);
    }
  };
  return (id: string): void => {
    if (asking.has(id)) return;
    asking.add(id);
    void ask(id, 0).finally(() => asking.delete(id));
  };
}
