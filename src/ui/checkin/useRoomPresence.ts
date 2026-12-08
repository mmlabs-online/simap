"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PresenceApi } from "./presence-api";
import {
  applyRoomPresenceResult,
  INITIAL_ROOM_PRESENCE as INITIAL,
  type RoomPresenceState,
} from "./room-presence-state";

/** Who is checked in to one room today. Stale answers (older request, other room) are dropped. `refresh` refetches without a skeleton, keeps the data on failure and resolves to true when the read worked (polling, SIM-060). */
export function useRoomPresence(api: PresenceApi, roomId: string | null) {
  const [state, setState] = useState<RoomPresenceState>(INITIAL);
  const counter = useRef(0);
  const [answered, setAnswered] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(
    async (quiet: boolean): Promise<boolean> => {
      const id = ++counter.current;
      if (roomId === null) {
        setState(INITIAL);
        return false;
      }
      if (!quiet) setState(INITIAL);
      const r = await api.room(roomId);
      if (!mounted.current || id !== counter.current) return r.ok;
      setAnswered(id);
      setState((prev) => applyRoomPresenceResult(prev, r, quiet));
      return r.ok;
    },
    [api, roomId],
  );

  const refresh = useCallback(() => load(true), [load]);

  useEffect(() => {
    void load(false);
  }, [load]);

  /** `answered`: the id of the last request that completed (ok or failed) and was not stale; `nextSeq` is the id the next request gets (GAME-035). */
  const nextSeq = useCallback(() => counter.current + 1, []);

  return { ...state, refresh, answered, nextSeq };
}
