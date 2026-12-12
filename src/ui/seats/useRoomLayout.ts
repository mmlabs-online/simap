"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MapLoadState } from "@/lib/sprites/map-view";
import { keepRowsOnError } from "./seat-actions";
import type { SeatsApi } from "./seats-api";

const LOADING: MapLoadState = { status: "loading", view: null, errorCode: null };

/**
 * Loads the room's layout once the room id is known. Stale responses are dropped; after a first
 * success the old map stays on screen during a reload and after a transient failure.
 */
export function useRoomLayout(seatsApi: SeatsApi, roomId: string | null) {
  // The room the current `state.view` belongs to is kept with it (it lags `roomId` during a reload).
  const [held, setHeld] = useState<{ roomId: string | null; state: MapLoadState }>({
    roomId: null,
    state: LOADING,
  });
  const counter = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Resolves false only when this call's own load failed; stale or unmounted calls resolve true. */
  const reload = useCallback(async (): Promise<boolean> => {
    if (roomId === null) return true;
    const id = ++counter.current;
    const result = await seatsApi.layout(roomId);
    if (!mounted.current || id !== counter.current) return true;
    setHeld((prev) =>
      result.ok
        ? { roomId, state: { status: "ready", view: result.value, errorCode: null } }
        : {
            roomId: keepRowsOnError(result.code) ? prev.roomId : null,
            state: {
              status: "error",
              view: keepRowsOnError(result.code) ? prev.state.view : null,
              errorCode: result.code,
            },
          },
    );
    return result.ok;
  }, [roomId, seatsApi]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { state: held.state, roomId: held.roomId, reload };
}
