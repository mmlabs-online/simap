import "server-only";
import { encodeComment, encodeEvent, encodeRetry } from "@/lib/sse/encode";
import type { MemberSignalKind, RoomSignalKind } from "@/lib/realtime/signal";
import type { OrgScope } from "@/server/http/org-scope";
import type { Hub } from "./hub";

type Timer = unknown;

export const PING_MS = 25_000;
export const MAX_OPEN_MS = 60 * 60_000;
export const RETRY_MS = 5000;

export type StreamDeps = {
  hub: Pick<Hub, "subscribe">;
  scope: OrgScope;
  roomId: string;
  /** Verified token sub; the per-caller stream limit counts by it (SIM-122). */
  callerSub: string;
  /** Verified token expiry, epoch ms; absent -> only the 60-min cap applies (A6). */
  expiresAt?: number;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => Timer;
  clearTimer: (t: Timer) => void;
  signal?: AbortSignal;
};

/**
 * One SSE body for a room (D93): `retry` + `ready` at open, `signal` frames from the hub, `: ping` every 25 s. It ends
 * at the token's expiry (at most 60 min after open), on client abort / cancel, a failed write, or when the hub closes
 * it. Every end goes through one idempotent `cleanup`. Returns null when the hub is at its cap or the caller is at the per-caller limit.
 * A reader that stops reading is closed once its queue is full.
 * Problems after the Response is returned only close the stream; no status can follow (R7).
 */
export function openRoomStream(d: StreamDeps): ReadableStream<Uint8Array> | null {
  return openSignalStream<RoomSignalKind>({
    subscribe: (sub) => d.hub.subscribe(d.scope.orgId, d.roomId, d.callerSub, sub),
    expiresAt: d.expiresAt,
    now: d.now,
    setTimer: d.setTimer,
    clearTimer: d.clearTimer,
    signal: d.signal,
  });
}

export type MemberStreamDeps = {
  hub: Pick<Hub, "subscribeMember">;
  scope: OrgScope;
  memberId: string;
  expiresAt?: number;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => Timer;
  clearTimer: (t: Timer) => void;
  signal?: AbortSignal;
};

/** The same SSE body as `openRoomStream`, for one member's `notification` signals (NTF-01). Null at the member cap or per-member limit. */
export function openMemberStream(d: MemberStreamDeps): ReadableStream<Uint8Array> | null {
  return openSignalStream<MemberSignalKind>({
    subscribe: (sub) => d.hub.subscribeMember(d.scope.orgId, d.memberId, sub),
    expiresAt: d.expiresAt,
    now: d.now,
    setTimer: d.setTimer,
    clearTimer: d.clearTimer,
    signal: d.signal,
  });
}

type SignalStreamDeps<K extends string> = {
  subscribe: (sub: { send(kind: K): void; close(): void }) => (() => void) | null;
  expiresAt?: number;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => Timer;
  clearTimer: (t: Timer) => void;
  signal?: AbortSignal;
};

function openSignalStream<K extends string>(
  d: SignalStreamDeps<K>,
): ReadableStream<Uint8Array> | null {
  const enc = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  let closed = false;
  let unsub: (() => void) | null = null;
  let pingTimer: Timer | null = null;
  let endTimer: Timer | null = null;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    unsub?.();
    if (pingTimer !== null) d.clearTimer(pingTimer);
    if (endTimer !== null) d.clearTimer(endTimer);
    d.signal?.removeEventListener("abort", cleanup);
    try {
      controller?.close();
    } catch {
      // already cancelled or errored
    }
  };

  const write = (frame: string) => {
    if (closed) return;
    if (controller!.desiredSize !== null && controller!.desiredSize <= 0) return cleanup();
    try {
      controller!.enqueue(enc.encode(frame));
    } catch {
      cleanup();
    }
  };

  unsub = d.subscribe({
    send: (kind) => write(encodeEvent("signal", JSON.stringify({ kind }))),
    close: cleanup,
  });
  if (!unsub) return null;

  const openAt = d.now();
  const ends = Math.min(d.expiresAt ?? Infinity, openAt + MAX_OPEN_MS);
  const ping = () => {
    pingTimer = d.setTimer(() => {
      write(encodeComment("ping"));
      if (!closed) ping();
    }, PING_MS);
  };

  return new ReadableStream<Uint8Array>(
    {
      start(c) {
        controller = c;
        if (d.signal?.aborted) return cleanup();
        d.signal?.addEventListener("abort", cleanup);
        write(encodeRetry(RETRY_MS) + encodeEvent("ready", "{}"));
        if (closed) return;
        ping();
        endTimer = d.setTimer(cleanup, Math.max(0, ends - d.now()));
      },
      cancel: cleanup,
    },
    { highWaterMark: 16 },
  );
}
