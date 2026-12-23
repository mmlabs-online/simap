import { TITLE_POLL_MS } from "./unread-title-poll";

/** Counts behind the tab title and favicon dot besides the shown room's chat (D131). Pure; timers and load injected. */
export type UnreadSummary = { mentions: number; notifications: number | null };

export type SummaryLoad =
  | { ok: true; mentions: number; notifications: number }
  | { ok: false; code: string };

/** Errors after which polling stops: `apiFetch` has already handled the session (as the bell does). */
const ACCESS_CODES: readonly string[] = [
  "unauthenticated",
  "forbidden",
  "member_deactivated",
  "org_maintenance",
  "org_required",
];

export type SummaryPollDeps = {
  /** `excludeRoom` is the shown room: its mentions are inside its own unread count. */
  load: (excludeRoom: string | null) => Promise<SummaryLoad>;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  onSummary: (s: UnreadSummary) => void;
};

/**
 * Loads at once and every 60 s, also while the tab is hidden. A room change resets mentions to 0 and reloads; a change
 * of visibility reloads, and becoming hidden clears the polled notifications (the bell stream closes while hidden).
 * A failed load keeps the last values and keeps polling; an access error stops it. Stale responses are dropped.
 */
export function createUnreadSummaryPoll(deps: SummaryPollDeps) {
  let started = false;
  let room: string | null = null;
  let hidden = false;
  let gen = 0;
  let timer: unknown = null;
  let state: UnreadSummary = { mentions: 0, notifications: null };
  let disposed = false;
  let halted = false;

  const set = (next: UnreadSummary) => {
    if (next.mentions === state.mentions && next.notifications === state.notifications) return;
    state = next;
    deps.onSummary(next);
  };
  const stop = () => {
    gen++;
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  };
  const tick = (exclude: string | null, mine: number) => {
    deps
      .load(exclude)
      .catch((): SummaryLoad => ({ ok: false, code: "unavailable" }))
      .then((r) => {
        if (disposed || mine !== gen) return;
        if (r.ok) set({ mentions: r.mentions, notifications: r.notifications });
        else if (ACCESS_CODES.includes(r.code)) {
          halted = true;
          return;
        }
        timer = deps.setTimer(() => {
          timer = null;
          tick(exclude, mine);
        }, TITLE_POLL_MS);
      });
  };

  return {
    /** Call whenever the shown room or the tab visibility changes (and once on mount). */
    update: (input: { roomId: string | null; hidden: boolean }) => {
      if (disposed || halted) return;
      const roomChanged = started && input.roomId !== room;
      const hiddenChanged = started && input.hidden !== hidden;
      if (started && !roomChanged && !hiddenChanged) return;
      started = true;
      room = input.roomId;
      hidden = input.hidden;
      if (roomChanged) set({ ...state, mentions: 0 });
      if (hiddenChanged && hidden) set({ ...state, notifications: null });
      stop();
      tick(room, gen);
    },
    dispose: () => {
      disposed = true;
      stop();
    },
  };
}
