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
import type { PositionsApi, PositionsResult } from "./positions-api";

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
  /** A destination an ask replaced before it was sent: sent again if the ask fails (PRE-17). */
  unsent: PositionWrite | null;
  /** A place the server gave but the map never walked to, because a newer write was waiting. */
  given: PositionWrite | null;
  /** A refused destination the map has not been told about, because an ask was waiting. */
  deferred: { code: string; write: PositionWrite } | null;
  /** The waiting or in-flight write is the one repeat of a failed one. */
  retried: boolean;
  /** The last write the server accepted, or an adopted one: what this tab last put there (GAME-035). Null: none yet. */
  ack: PositionWrite | null;
  /** The layout version last seen, to read again after a layout save. */
  layout: number | null;
};

const isAsk = (w: PositionWrite | null) => w?.kind === "move" && w.ask !== undefined;

/** Refusals after which repeating a write cannot help: the map handles the first, the others drop the entry. */
const NO_REPEAT: ReadonlySet<string> = new Set([
  "spot_taken",
  "not_checked_in",
  "not_checked_in_here",
  "not_your_chair",
]);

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
  /** `superseded`: a newer action is on its way, so the map must not react. */
  onRefused: (code: string, w: PositionWrite, superseded: boolean) => void;
  /** The server accepted an own write. */
  onWritten?: (w: PositionWrite) => void;
  /** The server holds a place it gave for an ask, and nothing newer is wanted: the character may walk there. */
  onAccepted?: (at: PositionWrite) => void;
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
      if (c === room) answered(c, w, r);
    });
  };

  /**
   * A failed walk while the server holds a given place the map does not show: sent once more. False when a repeat
   * cannot help.
   */
  const repeat = (c: Room, code: string, w: PositionWrite) => {
    if (!c.given || c.retried || NO_REPEAT.has(code)) return false;
    c.retried = true;
    c.queue = queueWrite(c.queue, w);
    return true;
  };

  /** The server cannot be brought to the map: the map goes to the place the server holds. */
  const follow = (c: Room) => {
    const { given } = c;
    c.given = c.unsent = c.deferred = null;
    if (given) o.onAccepted?.(given);
  };

  /**
   * A refusal for good of the newest write (nothing newer waits). A failed ask leaves the map's latest destination:
   * the one the ask replaced or the one whose refusal it put off; without either, the map goes to a place already
   * given. A failed walk with a given place is repeated once, then the map follows the server.
   */
  const refusedNewest = (c: Room, code: string, w: PositionWrite) => {
    if (!isAsk(w)) {
      if (repeat(c, code, w)) return o.onRefused(code, w, true);
      const lost = c.given !== null && c.retried;
      o.onRefused(code, w, lost);
      if (lost) follow(c);
      return;
    }
    if (c.given && !c.unsent && !c.deferred) {
      o.onRefused(code, w, true);
      return follow(c);
    }
    // The map may answer with a new ask: then the fallbacks wait for that one.
    o.onRefused(code, w, false);
    if (c.queue.queued !== null || c.queue.inFlight !== null) return;
    const { unsent, deferred } = c;
    c.unsent = c.deferred = null;
    if (unsent) c.queue = queueWrite(c.queue, unsent);
    else if (deferred && !repeat(c, deferred.code, deferred.write)) {
      o.onRefused(deferred.code, deferred.write, false);
    }
  };

  const answered = (c: Room, w: PositionWrite, r: PositionsResult<unknown>) => {
    const asked = isAsk(w);
    // An ask is acknowledged with the tile the server gave, which may not be the one asked for.
    const value = r.ok ? (r.value as { x: number; y: number } | null) : null;
    const at: PositionWrite | null =
      asked && w.kind === "move" && value
        ? { kind: "move", x: value.x, y: value.y, sit: w.sit }
        : null;
    if (r.ok) c.ack = at ?? w;
    const done = writeDone(c.queue, r, o.now());
    c.queue = done.state;
    // A write that waits now was wanted after this one.
    const newer = c.queue.queued;
    // A walk held back by a 429 gives way to a waiting ask: it is still wanted if that ask fails.
    if (done.limited && !asked && isAsk(newer) && !c.unsent) c.unsent = w;
    if (at) {
      // A destination replaced while this ask was in flight is newer than it: kept while an ask still waits.
      if (newer === null) c.unsent = null;
      c.deferred = null;
      // The server holds it whether or not the map will walk there.
      c.given = newer === null ? null : at;
      if (newer === null) o.onAccepted?.(at);
    } else if (r.ok) {
      c.given = null;
      c.retried = false;
      o.onWritten?.(w);
    }
    if (done.refused) {
      const { code, write } = done.refused;
      if (newer === null) refusedNewest(c, code, write);
      else {
        if (!asked && isAsk(newer) && !c.unsent) c.deferred = done.refused;
        o.onRefused(code, write, true);
      }
    }
    if (done.limited) c.resync = true;
    else if (c.resync || done.refused) {
      c.resync = false;
      refresh();
    }
    pump(c);
  };

  const write = (w: PositionWrite) => {
    if (!room) return;
    const waiting = room.queue.queued;
    room.retried = false;
    if (!isAsk(w)) room.unsent = room.deferred = null;
    else if (waiting && !isAsk(waiting)) room.unsent = waiting;
    room.queue = queueWrite(room.queue, w);
    pump(room);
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
        unsent: null,
        given: null,
        deferred: null,
        retried: false,
        ack: null,
        layout: null,
      };
      room = c;
      refresh();
    },
    refresh,
    write,
    /**
     * The layout shown for the room. After a save the server checks a position against the new layout on a read, so
     * a new version reads once.
     */
    layout(version: number | null) {
      if (!room || version === null || version === room.layout) return;
      const first = room.layout === null;
      room.layout = version;
      if (!first) refresh();
    },
    /** The member asked to be where they already are (no walk): it still replaces a waiting ask. */
    stay(w: PositionWrite) {
      if (room && (isAsk(room.queue.queued) || isAsk(room.queue.inFlight))) write(w);
    },
    /**
     * The presence changed (check-out, check-in, another seat): the character goes home, so nothing wanted before may
     * reach the server after it. With a write still pending, "back at home" is written after it.
     */
    interrupt() {
      const c = room;
      if (!c) return;
      c.given = c.unsent = c.deferred = null;
      if (c.queue.inFlight !== null || c.queue.queued !== null) write({ kind: "reset" });
    },
    /** This tab follows another tab's write (GAME-035): it becomes the last own entry this tab knows about. */
    adopt(w: PositionWrite) {
      if (!room) return;
      room.given = null;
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
    /** The version of the layout shown for this room; null while unknown. */
    layoutVersion?: number | null;
    onRefused?: (code: string, w: PositionWrite, superseded: boolean) => void;
    onWritten?: (w: PositionWrite) => void;
    onAccepted?: (at: PositionWrite) => void;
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
        onRefused: (code, w, superseded) => latest.current.onRefused?.(code, w, superseded),
        onWritten: (w) => latest.current.onWritten?.(w),
        onAccepted: (at) => latest.current.onAccepted?.(at),
      }),
    [api],
  );
  useEffect(() => {
    sync.open(roomId);
  }, [sync, roomId]);
  useEffect(() => {
    sync.layout(o.layoutVersion ?? null);
  }, [sync, roomId, o.layoutVersion]);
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
    stay: sync.stay,
    interrupt: sync.interrupt,
    adopt: sync.adopt,
  };
}
