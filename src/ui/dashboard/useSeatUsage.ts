"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SeatHistoryDto, SeatHistoryRange } from "@/lib/dashboard/seat-history";
import type { DashboardResult } from "./dashboard-api";
import type { SeatHistoryApi, SeatHistoryQuery } from "./seat-history-api";

export type SeatUsageState = {
  status: "loading" | "error" | "ready";
  data: SeatHistoryDto | null;
  errorCode: string | null;
  refreshing: boolean;
};

export const INITIAL_STATE: SeatUsageState = {
  status: "loading",
  data: null,
  errorCode: null,
  refreshing: false,
};

/** Counter guard: only the latest request, and none after `close()`, is current. */
export function createLatestGate() {
  let counter = 0;
  let closed = false;
  return {
    begin: () => ++counter,
    isCurrent: (id: number) => !closed && id === counter,
    close: () => {
      closed = true;
    },
  };
}
export type LatestGate = ReturnType<typeof createLatestGate>;

/** A new request keeps ready data visible (refreshing); from loading or error it starts over. */
export function startState(prev: SeatUsageState): SeatUsageState {
  return prev.status === "ready" && prev.data
    ? { ...prev, refreshing: true }
    : { ...INITIAL_STATE };
}

export function resultState(result: DashboardResult<SeatHistoryDto>): SeatUsageState {
  return result.ok
    ? { status: "ready", data: result.value, errorCode: null, refreshing: false }
    : { status: "error", data: null, errorCode: result.code, refreshing: false };
}

/** The next state for one request, or null when a newer request or an unmount made it stale. */
export async function loadSeatUsage(
  api: SeatHistoryApi,
  query: SeatHistoryQuery,
  gate: LatestGate,
): Promise<SeatUsageState | null> {
  const id = gate.begin();
  const result = await api.get(query);
  return gate.isCurrent(id) ? resultState(result) : null;
}

/** Loads seat history for a range and an optional room; refetches when either changes. */
export function useSeatUsage(api: SeatHistoryApi, range: SeatHistoryRange, roomId: string | null) {
  const [state, setState] = useState<SeatUsageState>(INITIAL_STATE);
  const [nonce, setNonce] = useState(0);
  const gate = useRef<LatestGate | null>(null);

  // A fresh gate per mount: StrictMode runs mount, cleanup, mount, and a closed gate never reopens.
  useEffect(() => {
    const g = createLatestGate();
    gate.current = g;
    return () => g.close();
  }, []);

  useEffect(() => {
    setState(startState);
    void loadSeatUsage(api, { range, roomId }, gate.current!).then((next) => {
      if (next) setState(next);
    });
  }, [api, range, roomId, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { state, reload };
}
