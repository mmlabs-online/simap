"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ServerClock } from "@/lib/lottery/clock";
import type { TugRoomState } from "@/lib/tug/play";
import { POSITIONS_POLL_MS } from "../checkin/usePositions";
import { createBattleSync } from "../pet-battle/battle-sync";
import type { RoomTugApi } from "./room-api";

export type RoomTugSnapshot = {
  roomId: string;
  state: TugRoomState;
  /** The server clock of the latest read. */
  clock: ServerClock;
};

/**
 * The tug-of-war machines of the shown room (GAM-21). `active`: the room has a machine, so it is read. `live`: the
 * signal stream is up (no interval poll then, and none while the game is off). `layoutVersion`: a changed layout is
 * read again. `refresh` is for a `tug` signal and `ready`.
 */
export function useRoomTug(
  api: RoomTugApi,
  roomId: string | null,
  o: { active: boolean; live: boolean; layoutVersion: number | null },
): { snapshot: RoomTugSnapshot | null; refresh: () => void } {
  const [snapshot, setSnapshot] = useState<RoomTugSnapshot | null>(null);
  const sync = useMemo(
    () =>
      roomId === null
        ? null
        : createBattleSync<TugRoomState>({
            read: (signal) => api.room(roomId, signal),
            // End times are handled by `useTugScene`, without a read.
            wakeAt: () => null,
            margin: 0,
            perfNow: () => performance.now(),
            isVisible: () => document.visibilityState === "visible",
            onValue: (state, clock) =>
              setSnapshot((prev) =>
                // A game that stays off changes nothing on the map.
                !state.enabled && prev?.roomId === roomId && !prev.state.enabled
                  ? prev
                  : { roomId, state, clock },
              ),
            // A failed read keeps the last answer.
            onError: () => {},
          }),
    [api, roomId],
  );
  const current = o.active && snapshot?.roomId === roomId ? snapshot : null;
  const off = current?.state.enabled === false;
  useEffect(() => {
    sync?.setPoll(o.live || off ? null : POSITIONS_POLL_MS);
  }, [sync, o.live, off]);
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
  // Turning active reads already (`start`): only a later change of this room's layout reads again.
  const seen = useRef<{ sync: unknown; version: number | null }>({ sync: null, version: null });
  useEffect(() => {
    const last = seen.current;
    seen.current = { sync: o.active ? sync : null, version: o.layoutVersion };
    if (o.active && last.sync === sync && last.version !== o.layoutVersion) sync?.refresh();
  }, [sync, o.active, o.layoutVersion]);
  const refresh = useCallback(() => {
    sync?.refresh();
  }, [sync]);
  return { snapshot: current, refresh };
}
