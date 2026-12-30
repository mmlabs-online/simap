/** The request header that carries the security-check token of a chat post (D272). Never put the token in a URL. */
export const CHAT_CHECK_HEADER = "x-turnstile-token";

/** Tokens live 300 s; an unused one is dropped before that. */
const MAX_AGE_MS = 240_000;
const WAIT_MS = 10_000;
const CHALLENGE_WAIT_MS = 120_000;

/** One run of the widget; it reports back through `token`, `failed`, `expired` and `challenge`. */
export type PostTokenDriver = { start: () => void };

type Waiter = { resolve: (token: string | null) => void; timer?: ReturnType<typeof setTimeout> };

/**
 * The token source of the composer: `warm` starts a run early, `take` returns each token at most once, or null when
 * none can be had. One widget runs one token at a time.
 */
export function createPostTokenSource({
  onChallenge = () => {},
}: { onChallenge?: (open: boolean) => void } = {}) {
  let driver: PostTokenDriver | null = null;
  let cached: { token: string; at: number } | null = null;
  let running = false;
  let open = false;
  const waiters: Waiter[] = [];

  const setOpen = (v: boolean) => {
    if (open === v) return;
    open = v;
    onChallenge(v);
  };
  const fresh = () => {
    if (cached && Date.now() - cached.at >= MAX_AGE_MS) cached = null;
    return cached !== null;
  };
  const run = () => {
    if (running || !driver) return;
    running = true;
    driver.start();
  };
  const settle = (waiter: Waiter, token: string | null) => {
    clearTimeout(waiter.timer);
    waiter.resolve(token);
  };
  const failAll = () => {
    running = false;
    setOpen(false);
    for (const w of waiters.splice(0)) settle(w, null);
  };
  const arm = (waiter: Waiter) => {
    clearTimeout(waiter.timer);
    waiter.timer = setTimeout(failAll, open ? CHALLENGE_WAIT_MS : WAIT_MS);
  };

  return {
    /** Connects the widget. The returned call disconnects it and ends every wait with null. */
    attach(next: PostTokenDriver): () => void {
      driver = next;
      return () => {
        if (driver !== next) return;
        driver = null;
        cached = null;
        failAll();
      };
    },
    warm(): void {
      if (!fresh()) run();
    },
    take(): Promise<string | null> {
      if (fresh()) {
        const { token } = cached!;
        cached = null;
        return Promise.resolve(token);
      }
      if (!driver) return Promise.resolve(null);
      return new Promise((resolve) => {
        const waiter: Waiter = { resolve };
        waiters.push(waiter);
        arm(waiter);
        run();
      });
    },
    token(token: string): void {
      running = false;
      setOpen(false);
      const waiter = waiters.shift();
      if (!waiter) {
        cached = { token, at: Date.now() };
        return;
      }
      settle(waiter, token);
      if (waiters.length > 0) run();
    },
    failed: failAll,
    expired(): void {
      cached = null;
    },
    challenge(isOpen: boolean): void {
      setOpen(isOpen);
      if (isOpen) waiters.forEach(arm);
    },
  };
}

export type PostTokenSource = ReturnType<typeof createPostTokenSource>;
