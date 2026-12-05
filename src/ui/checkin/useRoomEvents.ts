"use client";

import { useEffect, useRef, useState } from "react";
import type { ApiFetch } from "@/lib/api/fetch";
import { createRoomEventsClient } from "@/lib/realtime/client";
import { openEventStream } from "@/lib/realtime/open-stream";
import type { RoomSignalKind } from "@/lib/realtime/signal";

type Handlers = {
  onPresence: () => void;
  onChat: () => void;
  /** Every time the stream becomes live: refetch once to cover signals missed while it was down. */
  onReady: () => void;
};

const kindOf = (data: string): RoomSignalKind | null => {
  try {
    const k = (JSON.parse(data) as { kind?: unknown } | null)?.kind;
    return k === "presence" || k === "chat" ? k : null;
  } catch {
    return null;
  }
};

/**
 * Room signal stream (D93): reads `GET /api/rooms/:id/events` with a bearer through `apiFetch`, calls the handlers on
 * signals and reports `live`. While live the polls only run as a safety net; while down they run at the D76 / D92 cadence.
 */
export function useRoomEvents(apiFetch: ApiFetch, roomId: string | null, handlers: Handlers) {
  const [live, setLive] = useState(false);
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    setLive(false);
    if (roomId === null) return;
    const open = openEventStream({
      apiFetch,
      url: `/api/rooms/${roomId}/events`,
      parseKind: kindOf,
    });
    const client = createRoomEventsClient({
      open,
      isVisible: () => document.visibilityState === "visible",
      now: () => Date.now(),
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (h) => window.clearTimeout(h as number),
      random: Math.random,
      onLive: setLive,
      onSignal: (kind) => {
        if (kind === "presence") latest.current.onPresence();
        else latest.current.onChat();
      },
      onReady: () => latest.current.onReady(),
    });
    document.addEventListener("visibilitychange", client.visibilityChanged);
    client.start();
    return () => {
      document.removeEventListener("visibilitychange", client.visibilityChanged);
      client.dispose();
    };
  }, [apiFetch, roomId]);

  return { live };
}
