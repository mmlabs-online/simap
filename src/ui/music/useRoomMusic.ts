"use client";

import { useEffect, useMemo, useState } from "react";
import {
  anchorFrom,
  dayEndDelayMs,
  expectedOffsetMs,
  trackEndDelayMs,
  type Anchor,
} from "@/lib/music/sync";
import type { MusicStateDto } from "@/lib/music/types";
import type { RoomMusicApi } from "./room-music-api";

/** The re-read period while the signal stream is down (PRE-06 fallback; same as the positions poll). */
export const MUSIC_POLL_MS = 30_000;
/** A stale answer (the same track, still past its end) is read again after this long, at most `STALE_RETRIES` times. */
export const STALE_RETRY_MS = 1000;
export const STALE_RETRIES = 3;

/** The music state of the shown room. `anchor` is set while playing: the local time at which offset 0 played. */
export type RoomMusicSnapshot = { state: MusicStateDto; anchor: Anchor | null };

type Room = {
  id: string;
  loading: boolean;
  again: boolean;
  endTimer: ReturnType<typeof setTimeout> | null;
  staleTries: number;
};

/**
 * One music state reader for the shown room (PRE-13). Coalesces reads (one in flight plus an `again` flag), re-reads
 * when the current track ends, and while the stream is down polls every 30 s. A hidden tab makes no poll, only the
 * track-end re-read, and re-reads once when shown again.
 */
export function createRoomMusicSync(o: {
  api: Pick<RoomMusicApi, "read">;
  now: () => number;
  isVisible: () => boolean;
  onState: (roomId: string | null, snapshot: RoomMusicSnapshot | null) => void;
}) {
  let room: Room | null = null;
  let poll: ReturnType<typeof setInterval> | null = null;

  const clearEnd = (c: Room) => {
    if (c.endTimer) clearTimeout(c.endTimer);
    c.endTimer = null;
  };

  function schedule(c: Room, snap: RoomMusicSnapshot, receivedAtPerf: number) {
    clearEnd(c);
    const { state, anchor } = snap;
    if (state.status !== "playing" || anchor === null || state.track === null) {
      c.staleTries = 0;
      return;
    }
    const durationMs = state.track.durationMs;
    let delay: number;
    if (expectedOffsetMs(anchor, receivedAtPerf) >= durationMs) {
      if (c.staleTries >= STALE_RETRIES) return;
      c.staleTries += 1;
      delay = STALE_RETRY_MS;
    } else {
      c.staleTries = 0;
      delay = trackEndDelayMs(anchor, durationMs, receivedAtPerf);
      // A lounge queue empties at the UTC+7 day end (PRE-15): read again then at the latest.
      if (state.source === "lounge") delay = Math.min(delay, dayEndDelayMs(state.serverTimeMs));
    }
    c.endTimer = setTimeout(refresh, delay);
  }

  function refresh() {
    const c = room;
    if (!c) return;
    if (c.loading) {
      c.again = true;
      return;
    }
    c.loading = true;
    void o.api.read(c.id).then((r) => {
      if (room !== c) return;
      c.loading = false;
      if (r.ok) {
        const { state, sentAtPerf, receivedAtPerf } = r.value;
        const anchor =
          state.status === "playing" && state.startedAtMs !== null
            ? anchorFrom({
                startedAtMs: state.startedAtMs,
                serverTimeMs: state.serverTimeMs,
                sentAtPerf,
                receivedAtPerf,
              })
            : null;
        const snap = { state, anchor };
        schedule(c, snap, receivedAtPerf);
        o.onState(c.id, snap);
      }
      if (c.again) {
        c.again = false;
        refresh();
      }
    });
  }

  return {
    /** Shows a room (null: none) and reads it. */
    open(id: string | null) {
      if (room) clearEnd(room);
      room = null;
      o.onState(null, null);
      if (id === null) return;
      room = { id, loading: false, again: false, endTimer: null, staleTries: 0 };
      refresh();
    },
    refresh,
    /** The tab became visible: read once. */
    visible() {
      refresh();
    },
    /** While the stream is down and the tab visible, read every 30 s; while live, never. */
    setLive(live: boolean) {
      if (live) {
        if (poll !== null) clearInterval(poll);
        poll = null;
      } else if (poll === null) {
        poll = setInterval(() => {
          if (o.isVisible()) refresh();
        }, MUSIC_POLL_MS);
      }
    },
    dispose() {
      if (room) clearEnd(room);
      room = null;
      if (poll !== null) clearInterval(poll);
      poll = null;
    },
  };
}

/**
 * The music state of the shown room: null until the first read and for any other room. `live`: the signal stream is
 * up. `refresh` is for a `music` signal and `ready`.
 */
export function useRoomMusic(api: RoomMusicApi, roomId: string | null, o: { live: boolean }) {
  const [held, setHeld] = useState<{ roomId: string; snapshot: RoomMusicSnapshot } | null>(null);
  const sync = useMemo(
    () =>
      createRoomMusicSync({
        api,
        now: () => performance.now(),
        isVisible: () => document.visibilityState === "visible",
        onState: (id, snapshot) =>
          setHeld(id !== null && snapshot ? { roomId: id, snapshot } : null),
      }),
    [api],
  );
  useEffect(() => {
    sync.open(roomId);
  }, [sync, roomId]);
  useEffect(() => {
    sync.setLive(o.live);
  }, [sync, o.live]);
  useEffect(() => {
    // A hidden tab keeps playing; it only re-reads when shown again (PRE-13).
    const onVisible = () => {
      if (document.visibilityState === "visible") sync.visible();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [sync]);
  useEffect(() => () => sync.dispose(), [sync]);
  return {
    snapshot: held && held.roomId === roomId ? held.snapshot : null,
    refresh: sync.refresh,
  };
}
