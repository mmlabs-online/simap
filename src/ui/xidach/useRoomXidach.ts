"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ServerClock } from "@/lib/lottery/clock";
import { mergeRound, nextWake } from "@/lib/xidach/sheet";
import type { RoomXidachState } from "@/lib/xidach/view";
import { POSITIONS_POLL_MS } from "../checkin/usePositions";
import { createBattleSync } from "../pet-battle/battle-sync";
import type { XidachApi } from "./table-api";

/** Viewers read a little later than the round's own members, so they do not all read at the boundary. */
const ROOM_MARGIN_MS = 1000;

export type RoomXidachSnapshot = {
  roomId: string;
  state: RoomXidachState;
  /** The server clock of the latest read. */
  clock: ServerClock;
  /** The number of the latest read (`refresh` returns the first one that is newer than the call). */
  readNo: number;
};

/** The read to keep: an older answer about the same round does not move it back. */
function keep(prev: RoomXidachState | null, next: RoomXidachState): RoomXidachState {
  if (!prev?.round || !next.round || prev.round.id !== next.round.id) return next;
  const a = { serverNow: prev.serverNow, round: prev.round };
  const b = { serverNow: next.serverNow, round: next.round };
  return mergeRound(a, b) === b ? next : prev;
}

/**
 * The xì dách table of the shown room (GAM-16). `active`: the room has a table, so it is read. `live`: the signal
 * stream is up (no interval poll then). `refresh` is for an `xidach` signal and `ready`.
 */
export function useRoomXidach(
  api: XidachApi,
  roomId: string | null,
  o: { active: boolean; live: boolean },
): {
  state: RoomXidachState | null;
  snapshot: RoomXidachSnapshot | null;
  refresh: () => number;
} {
  const [snapshot, setSnapshot] = useState<RoomXidachSnapshot | null>(null);
  const sync = useMemo(
    () =>
      roomId === null
        ? null
        : createBattleSync<RoomXidachState>({
            read: (signal) => api.room(roomId, signal),
            wakeAt: (s) => nextWake(s.round),
            margin: ROOM_MARGIN_MS,
            perfNow: () => performance.now(),
            isVisible: () => document.visibilityState === "visible",
            onValue: (state, clock, readNo) =>
              setSnapshot((prev) => ({
                roomId,
                state: keep(prev?.roomId === roomId ? prev.state : null, state),
                clock,
                readNo,
              })),
            // A failed read keeps the last answer.
            onError: () => {},
          }),
    [api, roomId],
  );
  useEffect(() => {
    sync?.setPoll(o.live ? null : POSITIONS_POLL_MS);
  }, [sync, o.live]);
  useEffect(() => {
    if (!sync || !o.active) return;
    sync.start();
    const onVisible = () => {
      if (document.visibilityState === "visible") sync.visible();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      sync.stop();
    };
  }, [sync, o.active]);
  const refresh = useCallback(() => sync?.refresh() ?? Infinity, [sync]);
  const current = o.active && snapshot?.roomId === roomId ? snapshot : null;
  return { state: current?.state ?? null, snapshot: current, refresh };
}
