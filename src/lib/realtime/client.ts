import { ApiAccessError } from "@/lib/api/fetch";
import type { RoomSignalKind } from "./signal";

/** What the connection reports while a stream is open (the UI hook feeds these from the parsed SSE frames). */
export type EventsSink<K extends string = RoomSignalKind> = {
  /** The `ready` event: the stream is live. */
  onReady(): void;
  onSignal(kind: K): void;
  /** Any bytes arrived, pings included (resets the silence watchdog). */
  onBytes(): void;
};

export type RoomEventsDeps<K extends string = RoomSignalKind> = {
  /** Opens one stream; resolves when it ends cleanly, rejects on a non-200, a network error or `ApiAccessError`. */
  open: (signal: AbortSignal, sink: EventsSink<K>) => Promise<void>;
  isVisible: () => boolean;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  random: () => number;
  onLive: (live: boolean) => void;
  onSignal: (kind: K) => void;
  /** Every `ready` (also after a reconnect): refetch once to cover signals missed while down. */
  onReady: () => void;
};

export const BACKOFF_START_MS = 1000;
export const BACKOFF_MAX_MS = 30_000;
/** A clean close after at least this long live reconnects at once (token rotation); sooner goes through backoff. */
export const CLEAN_LIVE_MS = 10_000;
/** Live at least this long resets the backoff. */
export const RESET_LIVE_MS = 60_000;
/** No bytes (pings come every 25 s) for this long means a dead connection. */
export const SILENCE_MS = 60_000;

/** The stream endpoint answered 404: it is not available for this member, so the client stops for good. */
export class StreamUnavailableError extends Error {
  constructor() {
    super("stream_unavailable");
    this.name = "StreamUnavailableError";
  }
}

export type RoomEventsState = "idle" | "connecting" | "live" | "backoff" | "hidden" | "stopped";

/**
 * Connection state machine for the room event stream (D93, A4-A6). Pure: timers, clock, visibility and the open call
 * are injected. The stream closes while the browser tab is hidden and reopens when it is visible again.
 */
export function createRoomEventsClient<K extends string = RoomSignalKind>(deps: RoomEventsDeps<K>) {
  let state: RoomEventsState = "idle";
  let ac: AbortController | null = null;
  let liveSince: number | null = null;
  let failures = 0;
  let retryTimer: unknown = null;
  let silenceTimer: unknown = null;
  let session = 0;
  let isLive = false;

  const setLive = (live: boolean) => {
    if (live === isLive) return;
    isLive = live;
    deps.onLive(live);
  };
  const clearTimers = () => {
    if (retryTimer !== null) deps.clearTimer(retryTimer);
    if (silenceTimer !== null) deps.clearTimer(silenceTimer);
    retryTimer = silenceTimer = null;
  };
  const closeCurrent = () => {
    session++;
    clearTimers();
    ac?.abort();
    ac = null;
    liveSince = null;
  };
  const armSilence = (mine: number) => {
    if (silenceTimer !== null) deps.clearTimer(silenceTimer);
    silenceTimer = deps.setTimer(() => {
      if (mine === session) ended(mine, false, new Error("silence"));
    }, SILENCE_MS);
  };

  const connect = () => {
    closeCurrent();
    state = "connecting";
    const mine = session;
    const own = (ac = new AbortController());
    const sink: EventsSink<K> = {
      onReady: () => {
        if (mine !== session) return;
        liveSince = deps.now();
        state = "live";
        armSilence(mine);
        setLive(true);
        deps.onReady();
      },
      onSignal: (kind) => {
        if (mine === session) deps.onSignal(kind);
      },
      onBytes: () => {
        if (mine === session && state === "live") armSilence(mine);
      },
    };
    deps.open(own.signal, sink).then(
      () => ended(mine, true),
      (err) => ended(mine, false, err),
    );
  };

  const ended = (mine: number, clean: boolean, err?: unknown) => {
    if (mine !== session) return;
    const liveFor = liveSince === null ? 0 : deps.now() - liveSince;
    closeCurrent();
    setLive(false);
    if (err instanceof ApiAccessError || err instanceof StreamUnavailableError) {
      state = "stopped";
      return;
    }
    if (clean && liveFor >= CLEAN_LIVE_MS) {
      connect();
      return;
    }
    if (liveFor >= RESET_LIVE_MS) failures = 0;
    const base = Math.min(BACKOFF_MAX_MS, BACKOFF_START_MS * 2 ** failures);
    failures++;
    state = "backoff";
    retryTimer = deps.setTimer(
      () => {
        retryTimer = null;
        if (state === "backoff") connect();
      },
      base + Math.floor(deps.random() * base * 0.2),
    );
  };

  return {
    /** Opens the stream when the tab is visible; waits (`hidden`) otherwise. */
    start() {
      if (state !== "idle") return;
      if (deps.isVisible()) connect();
      else state = "hidden";
    },
    /** Call on `visibilitychange`. */
    visibilityChanged() {
      if (state === "stopped" || state === "idle") return;
      if (!deps.isVisible()) {
        if (state === "hidden") return;
        closeCurrent();
        setLive(false);
        state = "hidden";
      } else if (state === "hidden") {
        connect();
      }
    },
    state: () => state,
    dispose() {
      closeCurrent();
      state = "stopped";
      isLive = false;
    },
  };
}

export type RoomEventsClient = ReturnType<typeof createRoomEventsClient>;
