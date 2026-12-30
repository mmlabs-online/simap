import type { ChatResult } from "../checkin/chat-api";

/** The wait of the row after a press (GAM-16 *Quick lines*). */
export const QUICK_WAIT_MS = 3000;

/** What the row needs of the chat; null instead = the member may not post, so no row. */
export type QuickChat = {
  post: (roomId: string, body: string, token: string | null) => Promise<ChatResult<unknown>>;
  /** A token of the security check (D272); null = the check is off. */
  takeToken: (() => Promise<string | null>) | null;
  /** Gets a token ahead of a press; null = not now. */
  warm: (() => void) | null;
  /** A security check waits for the member's answer. */
  challenge: boolean;
  /** The composer is sending. */
  busy: boolean;
};

export type QuickNotice =
  | { kind: "sent"; line: string }
  | { kind: "lost" }
  | { kind: "noToken" }
  | { kind: "refused"; code: string }
  | null;

export type QuickState = {
  /** A line is on its way. */
  waiting: boolean;
  /** No press is taken. */
  locked: boolean;
  notice: QuickNotice;
};

/** The presses of the quick lines: one post at a time, the wait after each, and what to say. Never sends twice. */
export function createQuickLines(onChange: () => void) {
  let waiting = false;
  let cooling = false;
  let until = 0;
  let notice: QuickNotice = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const coolUntil = (time: number) => {
    until = time;
    cooling = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      cooling = false;
      if (notice?.kind === "sent") notice = null;
      onChange();
    }, time - Date.now());
  };
  const done = (next: NonNullable<QuickNotice>) => {
    waiting = false;
    notice = next;
    // A late answer: "sent" is still shown for a moment, with the row ready.
    if (next.kind === "sent" && !cooling) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        notice = null;
        onChange();
      }, QUICK_WAIT_MS);
    }
    onChange();
  };

  return {
    state: (): QuickState => ({ waiting, locked: waiting || cooling, notice }),
    /** A new round: the text goes, the wait stays. */
    clear(): void {
      notice = null;
      onChange();
    },
    /** `chat` is read again after the wait for a token, so the newest `post` sends. */
    async press(chat: () => QuickChat | null, roomId: string, line: string): Promise<void> {
      const first = chat();
      if (!first || first.busy || waiting || cooling) return;
      const pressed = Date.now();
      waiting = true;
      notice = null;
      coolUntil(pressed + QUICK_WAIT_MS);
      onChange();
      let token: string | null = null;
      if (first.takeToken) {
        token = await first.takeToken();
        if (token === null) return done({ kind: "noToken" });
      }
      const r = await (chat() ?? first).post(roomId, line, token);
      if (r.ok) return done({ kind: "sent", line });
      if (r.retryAfterS !== undefined) {
        const later = Date.now() + r.retryAfterS * 1000;
        if (later > Math.max(until, Date.now())) coolUntil(later);
      }
      done(
        r.code === "unavailable" || r.code === "internal"
          ? { kind: "lost" }
          : { kind: "refused", code: r.code },
      );
    },
  };
}
