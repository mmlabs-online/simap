"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ServerClock } from "@/lib/lottery/clock";
import { mergeBattle, nextBattleWake, type BattleRead } from "@/lib/pet-battle/sheet";
import type { RoomBattleState } from "@/lib/pet-battle/view";
import { POSITIONS_POLL_MS } from "../checkin/usePositions";
import type { BattleApi } from "./battle-api";
import { createBattleSync } from "./battle-sync";

/** Spectators read a little later than fighters, so they do not all read at the boundary. */
const ROOM_MARGIN_MS = 1000;

/** The read to keep: an older answer about the same match does not move it back. */
function keep(prev: RoomBattleState | null, next: RoomBattleState): RoomBattleState {
  if (!prev?.battle || !next.battle) return next;
  const a: BattleRead = { serverNow: prev.serverNow, battle: prev.battle };
  const b: BattleRead = { serverNow: next.serverNow, battle: next.battle };
  return mergeBattle(a, b) === b ? next : prev;
}

/**
 * The arena of the shown room (GAM-11). `active`: the room has an arena, so it is read; otherwise nothing is fetched.
 * `live`: the signal stream is up (no interval poll then). `refresh` is for a `battle` signal and `ready`.
 */
export function useRoomBattle(
  api: BattleApi,
  roomId: string | null,
  o: { active: boolean; live: boolean },
) {
  const [snapshot, setSnapshot] = useState<{
    roomId: string;
    state: RoomBattleState;
    /** The server clock of the latest read, for what the map shows at which moment. */
    clock: ServerClock;
    /** The number of the latest read (`refresh` returns the first one that is newer than the call). */
    readNo: number;
  } | null>(null);
  const sync = useMemo(
    () =>
      roomId === null
        ? null
        : createBattleSync<RoomBattleState>({
            read: (signal) => api.room(roomId, signal),
            wakeAt: (s) => nextBattleWake(s.battle),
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
  return {
    state: current?.state ?? null,
    /** The read with its clock, for the map. */
    snapshot: current,
    refresh,
  };
}
