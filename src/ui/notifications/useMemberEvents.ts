"use client";

import { useEffect, useRef, useState } from "react";
import type { ApiFetch } from "@/lib/api/fetch";
import { createRoomEventsClient } from "@/lib/realtime/client";
import { openEventStream } from "@/lib/realtime/open-stream";
import { memberKindOf, type MemberSignalKind } from "@/lib/realtime/signal";

type Handlers = {
  onSignal: (kind: MemberSignalKind) => void;
  /** Every time the stream becomes live: refetch once to cover signals missed while it was down. */
  onReady: () => void;
};

/**
 * Member signal stream (D93, NTF-01): reads `GET /api/me/events` with a bearer through `apiFetch`, calls the handlers
 * and reports `live`. A 404 stops the stream for good (the bell keeps polling); drops and 503 reconnect with backoff.
 */
export function useMemberEvents(apiFetch: ApiFetch, enabled: boolean, handlers: Handlers) {
  const [live, setLive] = useState(false);
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    setLive(false);
    if (!enabled) return;
    const client = createRoomEventsClient<MemberSignalKind>({
      open: openEventStream({
        apiFetch,
        url: "/api/me/events",
        parseKind: memberKindOf,
        stopOn404: true,
      }),
      isVisible: () => document.visibilityState === "visible",
      now: () => Date.now(),
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (h) => window.clearTimeout(h as number),
      random: Math.random,
      onLive: setLive,
      onSignal: (kind) => latest.current.onSignal(kind),
      onReady: () => latest.current.onReady(),
    });
    document.addEventListener("visibilitychange", client.visibilityChanged);
    client.start();
    return () => {
      document.removeEventListener("visibilitychange", client.visibilityChanged);
      client.dispose();
    };
  }, [apiFetch, enabled]);

  return { live };
}
