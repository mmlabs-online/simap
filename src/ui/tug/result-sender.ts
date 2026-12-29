/**
 * Sends the result of a finished match until the server answers, for up to 2 minutes (GAM-20 *Leaving*, D261). It lives
 * outside React, so it goes on when the sheet closes or its page unmounts. Nothing is stored: a reload loses the job.
 */
import type { TugResultAnswer } from "@/lib/tug/play";
import type { BattleFailure, BattleResult } from "../pet-battle/battle-api";
import { onBeforeUnload } from "../roomlayout/leave-guard";
import type { TugGame } from "./play-flow";

/** Seconds between tries; the last one repeats. */
const WAITS_S = [1, 2, 4, 8, 10];

export type SendOutcome =
  | { ok: true; play: TugResultAnswer["play"] }
  /** `unconfirmed`: no answer until the deadline. */
  | { ok: false; code: string };

export type SendJob = {
  /** Who played: one organization's member. */
  owner: string;
  /** The finished match, as the sheet shows it. */
  game: TugGame;
  /** A try has failed and another is coming. */
  retrying: boolean;
  outcome: SendOutcome | null;
};

type Listener = (e: Event) => void;
type Target = {
  addEventListener: (type: string, fn: Listener) => void;
  removeEventListener: (type: string, fn: Listener) => void;
};
export type SenderPage = { win: Target; doc: Target & { visibilityState: string } };

/** An answer that no further try can change. */
const stops = (res: BattleFailure): boolean =>
  res.status === 400 ||
  res.status === 404 ||
  res.status === 422 ||
  res.code === "play_closed" ||
  res.code === "member_deactivated";

export function createResultSender(o: { perfNow: () => number; page: () => SenderPage | null }) {
  type Entry = { job: SendJob; off: () => void };
  const jobs = new Map<string, Entry>();
  const listeners = new Map<string, Set<(job: SendJob) => void>>();

  return {
    job: (owner: string): SendJob | null => jobs.get(owner)?.job ?? null,

    /** Calls `fn` with every change of the owner's job; the returned function ends that. */
    subscribe(owner: string, fn: (job: SendJob) => void): () => void {
      const set = listeners.get(owner) ?? new Set();
      listeners.set(owner, set.add(fn));
      return () => void set.delete(fn);
    },

    /** Forgets an answered job, once the member has seen it. A pending one stays. */
    clear(owner: string) {
      if (jobs.get(owner)?.job.outcome) jobs.delete(owner);
    },

    start(p: {
      owner: string;
      game: TugGame;
      /** The last try, on `perfNow`. */
      deadline: number;
      /** One try, always with the same body. */
      send: () => Promise<BattleResult<TugResultAnswer>>;
    }) {
      const before = jobs.get(p.owner);
      if (before && !before.job.outcome) return;

      const entry: Entry = {
        job: { owner: p.owner, game: p.game, retrying: false, outcome: null },
        off: () => {},
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      let busy = false;
      let tries = 0;

      const change = (patch: Partial<SendJob>) => {
        entry.job = { ...entry.job, ...patch };
        for (const fn of [...(listeners.get(p.owner) ?? [])]) fn(entry.job);
      };
      const end = (outcome: SendOutcome) => {
        clearTimeout(timer);
        entry.off();
        change({ retrying: false, outcome });
      };

      const attempt = async () => {
        if (busy || entry.job.outcome) return;
        busy = true;
        clearTimeout(timer);
        const last = o.perfNow() >= p.deadline;
        const res = await p.send();
        busy = false;
        if (res.ok) return end({ ok: true, play: res.value.value.play });
        if (stops(res)) return end({ ok: false, code: res.code });
        if (last) return end({ ok: false, code: "unconfirmed" });
        const wait = Math.max(
          WAITS_S[Math.min(tries++, WAITS_S.length - 1)]!,
          res.retryAfterS ?? 0,
        );
        // Cut to the deadline: the try there is the last.
        const ms = Math.max(0, Math.min(wait * 1000, p.deadline - o.perfNow()));
        timer = setTimeout(() => void attempt(), ms);
        change({ retrying: true });
      };

      const page = o.page();
      if (page) {
        const now = () => void attempt();
        const visible = () => {
          if (page.doc.visibilityState === "visible") now();
        };
        // One function a job: the same one twice would be added once and removed for both.
        const unload = (e: Event) => onBeforeUnload(e);
        page.win.addEventListener("online", now);
        page.win.addEventListener("beforeunload", unload);
        page.doc.addEventListener("visibilitychange", visible);
        entry.off = () => {
          page.win.removeEventListener("online", now);
          page.win.removeEventListener("beforeunload", unload);
          page.doc.removeEventListener("visibilitychange", visible);
        };
      }
      jobs.set(p.owner, entry);
      void attempt();
    },
  };
}

export type ResultSender = ReturnType<typeof createResultSender>;

/** The sender of the app. */
export const tugResultSender = createResultSender({
  perfNow: () => performance.now(),
  page: () => (typeof window === "undefined" ? null : { win: window, doc: document }),
});
