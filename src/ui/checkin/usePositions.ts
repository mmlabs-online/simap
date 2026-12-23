"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  EMPTY_QUEUE,
  due,
  queueWrite,
  writeDone,
  type PositionWrite,
  type QueueState,
} from "@/lib/realtime/position-queue";
import type { RoomPositionsResponse } from "@/lib/realtime/positions";
import type { PositionsApi } from "./positions-api";

/** The re-read period while the signal stream is down (D76 lower bound). */
export const POSITIONS_POLL_MS = 30_000;

type Room = {
  id: string;
  loading: boolean;
  again: boolean;
  queue: QueueState;
  timer: ReturnType<typeof setTimeout> | null;
  /** A 429 happened: read again once the resend has settled. */
  resync: boolean;
  /** Counts the writes sent: a read that started before one is not proof of the server's state after it. */
  writeSeq: number;
  /** The last write the server accepted, or an adopted one: what this tab last put there (GAME-035). Null: none yet. */
  ack: PositionWrite | null;
};

/** What a delivered snapshot says about this tab's own writes (GAME-035). */
export type SnapshotMeta = { stable: boolean; ack: PositionWrite | null };

/**
 * The positions of one room (PRE-09 shared positions) without React: reads coalesced (one in flight, one queued),
 * writes latest-wins with one in flight and one timer for a 429 hold, and a re-read while the stream is down.
 * Answers of a previous room are dropped. Nothing here retries a write blindly.
 */
export function createPositionsSync(o: {
  api: PositionsApi;
  now: () => number;
  isVisible: () => boolean;
  /** `meta.stable`: no own write was sent, in flight or queued from before the read started until it arrived. */
  onSnapshot: (s: RoomPositionsResponse | null, meta: SnapshotMeta | null) => void;
  /** Called on every send of an own write: a snapshot delivered before it is no longer stable. */
  onUnstable?: () => void;
  /** Called when the comparison base changes by an adoption (not by an own write). */
  onAdopt?: (w: PositionWrite) => void;
  onRefused: (code: string, w: PositionWrite) => void;
  /** The server accepted an own write. */
  onWritten?: (w: PositionWrite) => void;
}) {
  let room: Room | null = null;
  let poll: ReturnType<typeof setInterval> | null = null;

  const idle = (c: Room) =>
    c.queue.inFlight === null && c.queue.queued === null && c.queue.holdUntil === null;

  const refresh = () => {
    const c = room;
    if (!c) return;
    if (c.loading) {
      c.again = true;
      return;
    }
    c.loading = true;
    void (async () => {
      do {
        c.again = false;
        const seq = c.writeSeq;
        const quiet = idle(c);
        const r = await o.api.read(c.id);
        if (c !== room) return;
        if (r.ok && r.value.roomId === c.id) {
          o.onSnapshot(r.value, { stable: quiet && seq === c.writeSeq && idle(c), ack: c.ack });
        }
      } while (c.again);
      c.loading = false;
    })();
  };

  const pump = (c: Room) => {
    if (c.timer !== null) clearTimeout(c.timer);
    c.timer = null;
    const d = due(c.queue, o.now());
    c.queue = d.state;
    if (d.wakeAt !== null) {
      c.timer = setTimeout(() => {
        c.timer = null;
        if (c === room) pump(c);
      }, d.wakeAt - o.now());
    }
    const w = d.send;
    if (w === null) return;
    c.writeSeq += 1;
    o.onUnstable?.();
    void o.api.write(c.id, w).then((r) => {
      if (c !== room) return;
      if (r.ok) c.ack = w;
      const done = writeDone(c.queue, r, o.now());
      c.queue = done.state;
      if (r.ok) o.onWritten?.(w);
      if (done.refused) o.onRefused(done.refused.code, done.refused.write);
      if (done.limited) c.resync = true;
      else if (c.resync || done.refused) {
        c.resync = false;
        refresh();
      }
      pump(c);
    });
  };

  return {
    /** Shows a room (null: none) and reads it. A reload never resets the position (BUG-022, PRE-09). */
    open(id: string | null) {
      if (room?.timer) clearTimeout(room.timer);
      room = null;
      o.onSnapshot(null, null);
      if (id === null) return;
      const c: Room = {
        id,
        loading: false,
        again: false,
        queue: EMPTY_QUEUE,
        timer: null,
        resync: false,
        writeSeq: 0,
        ack: null,
      };
      room = c;
      refresh();
    },
    refresh,
    write(w: PositionWrite) {
      if (!room) return;
      room.queue = queueWrite(room.queue, w);
      pump(room);
    },
    /** This tab follows another tab's write (GAME-035): it becomes the last own entry this tab knows about. */
    adopt(w: PositionWrite) {
      if (!room) return;
      room.ack = w;
      o.onAdopt?.(w);
    },
    /** While the stream is down and the tab visible, read every 30 s; while live, never. */
    setLive(live: boolean) {
      if (live) {
        if (poll !== null) clearInterval(poll);
        poll = null;
      } else if (poll === null) {
        poll = setInterval(() => {
          if (o.isVisible()) refresh();
        }, POSITIONS_POLL_MS);
      }
    },
    dispose() {
      if (room?.timer) clearTimeout(room.timer);
      room = null;
      if (poll !== null) clearInterval(poll);
      poll = null;
    },
  };
}

/**
 * The positions of the shown room. `live`: the signal stream is up. `onRefused` is for the sit-spot handling of GAME-033. Returns the last snapshot of
 * this room (null until the first read), `refresh` (a signal, `ready`, a presence change) and `write`.
 */
export function usePositions(
  api: PositionsApi,
  roomId: string | null,
  o: {
    live: boolean;
    onRefused?: (code: string, w: PositionWrite) => void;
    onWritten?: (w: PositionWrite) => void;
  },
) {
  const [state, setState] = useState<{
    snapshot: RoomPositionsResponse | null;
    stable: boolean;
    ack: PositionWrite | null;
  }>({ snapshot: null, stable: false, ack: null });
  const latest = useRef(o);
  latest.current = o;
  const sync = useMemo(
    () =>
      createPositionsSync({
        api,
        now: () => Date.now(),
        isVisible: () => document.visibilityState === "visible",
        onSnapshot: (snapshot, meta) =>
          setState({ snapshot, stable: meta?.stable ?? false, ack: meta?.ack ?? null }),
        onUnstable: () => setState((p) => (p.stable ? { ...p, stable: false } : p)),
        onAdopt: (w) => setState((p) => ({ ...p, ack: w })),
        onRefused: (code, w) => latest.current.onRefused?.(code, w),
        onWritten: (w) => latest.current.onWritten?.(w),
      }),
    [api],
  );
  useEffect(() => {
    sync.open(roomId);
  }, [sync, roomId]);
  useEffect(() => {
    sync.setLive(o.live);
  }, [sync, o.live]);
  useEffect(() => () => sync.dispose(), [sync]);
  return {
    snapshot: state.snapshot && state.snapshot.roomId === roomId ? state.snapshot : null,
    /** What this tab last wrote and whether the snapshot is safe to compare with it (GAME-035). */
    own: { stable: state.stable, ack: state.ack },
    refresh: sync.refresh,
    write: sync.write,
    adopt: sync.adopt,
  };
}
