/** Unread count for the tab title (PRE-08, D104). Pure; timers and the load are injected. */
export const TITLE_POLL_MS = 60_000;

export type TitleLoad = { ok: true; unread: number } | { ok: false; gone: boolean };

export type TitlePollDeps = {
  load: (roomId: string) => Promise<TitleLoad>;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  /** Called whenever the count to show changes. */
  onCount: (n: number) => void;
  /** The room no longer exists; polling stops. */
  onGone: () => void;
};

/**
 * Decides the count to show. While live (check-in view visible) it follows the published count and makes no request;
 * otherwise it loads at once and every 60 s (also while the tab is hidden). A failed load keeps the last count.
 * A room change resets the count to 0; live to poll on the same room keeps the last live count.
 */
export function createUnreadTitlePoll(deps: TitlePollDeps) {
  let room: string | null = null;
  let polling = false;
  let gen = 0;
  let timer: unknown = null;
  let count = 0;
  let disposed = false;

  const setCount = (n: number) => {
    if (n === count) return;
    count = n;
    deps.onCount(n);
  };
  const stop = () => {
    gen++;
    polling = false;
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  };
  const tick = (roomId: string, mine: number) => {
    deps
      .load(roomId)
      .catch((): TitleLoad => ({ ok: false, gone: false }))
      .then((r) => {
        if (disposed || mine !== gen) return;
        if (r.ok) setCount(r.unread);
        else if (r.gone) {
          deps.onGone();
          return;
        }
        timer = deps.setTimer(() => {
          timer = null;
          tick(roomId, mine);
        }, TITLE_POLL_MS);
      });
  };

  return {
    /** Call whenever the shown room, the live flag or the published count changes. */
    update: (input: { roomId: string | null; live: boolean; unread: number | null }) => {
      if (disposed) return;
      if (input.roomId !== room) {
        stop();
        room = input.roomId;
        setCount(0);
      }
      if (room === null) return;
      if (input.live) {
        stop();
        setCount(input.unread ?? 0);
        return;
      }
      if (polling) return;
      stop();
      polling = true;
      tick(room, gen);
    },
    dispose: () => {
      disposed = true;
      stop();
    },
  };
}
