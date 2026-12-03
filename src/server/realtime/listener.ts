import "server-only";
import { MEMBER_EVENTS_CHANNEL, ROOM_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import type { Hub } from "./hub";

type Timer = unknown;

/** The slice of `pg.Client` the listener uses. */
export type ListenClient = {
  query(text: string): Promise<unknown>;
  on(event: string, fn: (...args: any[]) => void): unknown;
  end(): Promise<void>;
};

export type ListenerDeps = {
  connect: () => Promise<ListenClient>;
  hub: Pick<Hub, "deliver" | "deliverMember" | "closeAll">;
  setTimer: (fn: () => void, ms: number) => Timer;
  clearTimer: (t: Timer) => void;
  random: () => number;
  /** Receives `{event}` objects only; never payloads or ids (R3). */
  log: (entry: Record<string, unknown>) => void;
};

const BACKOFF_START_MS = 1000;
const BACKOFF_MAX_MS = 30_000;
const PING_EVERY_MS = 60_000;
const PING_TIMEOUT_MS = 5000;

/**
 * One LISTEN connection per process (D93). On a drop it closes every open stream (A11) and reconnects with backoff.
 * Nothing connects until `ensureUp` / `start` is called.
 */
export function createListener(deps: ListenerDeps) {
  const { connect, hub, setTimer, clearTimer, random, log } = deps;
  let started = false;
  let current: ListenClient | null = null;
  let up = false;
  let failures = 0;
  let retryTimer: Timer | null = null;
  let pingTimer: Timer | null = null;
  let generation = 0;
  let waiters: Array<(ok: boolean) => void> = [];

  const clear = (t: Timer | null) => {
    if (t !== null) clearTimer(t);
  };

  const lost = (client: ListenClient, event: string) => {
    if (client !== current) return;
    current = null;
    up = false;
    generation++;
    clear(pingTimer);
    pingTimer = null;
    log({ event });
    hub.closeAll();
    client.end().catch(() => {});
    schedule();
  };

  const schedule = () => {
    if (retryTimer !== null) return;
    const base = Math.min(BACKOFF_MAX_MS, BACKOFF_START_MS * 2 ** failures);
    failures++;
    retryTimer = setTimer(
      () => {
        retryTimer = null;
        void attempt();
      },
      base + Math.floor(random() * base * 0.2),
    );
  };

  const armPing = (client: ListenClient) => {
    pingTimer = setTimer(() => {
      pingTimer = null;
      let timeout: Timer | null = null;
      const timedOut = new Promise<never>((_, reject) => {
        timeout = setTimer(() => reject(new Error("timeout")), PING_TIMEOUT_MS);
      });
      Promise.race([client.query("select 1"), timedOut]).then(
        () => {
          clear(timeout);
          if (client === current) armPing(client);
        },
        () => {
          clear(timeout);
          lost(client, "listener_ping_failed");
        },
      );
    }, PING_EVERY_MS);
  };

  const attempt = async () => {
    const gen = ++generation;
    let client: ListenClient | null = null;
    try {
      client = await connect();
      const c = client;
      c.on("notification", (m: { channel?: string; payload?: string }) => {
        if (c !== current) return;
        if (m.channel === ROOM_EVENTS_CHANNEL) hub.deliver(m.payload ?? "");
        else if (m.channel === MEMBER_EVENTS_CHANNEL) hub.deliverMember(m.payload ?? "");
      });
      c.on("error", () => lost(c, "listener_error"));
      c.on("end", () => lost(c, "listener_end"));
      current = c;
      await c.query(`LISTEN ${ROOM_EVENTS_CHANNEL}`);
      await c.query(`LISTEN ${MEMBER_EVENTS_CHANNEL}`);
      if (gen !== generation || c !== current) return;
      up = true;
      failures = 0;
      log({ event: "listener_up" });
      armPing(c);
      const ws = waiters;
      waiters = [];
      for (const w of ws) w(true);
    } catch {
      if (client !== null && client === current) {
        lost(client, "listener_connect_failed");
      } else {
        client?.end().catch(() => {});
        log({ event: "listener_connect_failed" });
        schedule();
      }
    }
  };

  const start = () => {
    if (started) return;
    started = true;
    void attempt();
  };

  return {
    start,
    isUp: () => up,
    /** True once the connection is listening, waiting up to `timeoutMs`; starts the listener on first use. */
    ensureUp(timeoutMs: number): Promise<boolean> {
      start();
      if (up) return Promise.resolve(true);
      return new Promise<boolean>((resolve) => {
        let timer: Timer | null = null;
        const done = (ok: boolean) => {
          clear(timer);
          waiters = waiters.filter((w) => w !== done);
          resolve(ok);
        };
        waiters.push(done);
        timer = setTimer(() => done(false), timeoutMs);
      });
    },
  };
}

export type Listener = ReturnType<typeof createListener>;
