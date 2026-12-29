"use client";

import { useEffect, useRef, useState } from "react";
import type { ApiFetch } from "@/lib/api/fetch";
import { createRoomEventsClient } from "@/lib/realtime/client";
import { openEventStream } from "@/lib/realtime/open-stream";
import { ROOM_SIGNAL_KINDS, type RoomSignalKind } from "@/lib/realtime/signal";

type Handlers = {
  onPresence: () => void;
  onChat: () => void;
  /** The room's positions changed (GAME-032): re-read them. */
  onPositions: () => void;
  /** The room's live emotes changed (PRE-11): re-read them. */
  onEmotes: () => void;
  /** The room's music changed (PRE-13): re-read it. Optional until the music panel exists. */
  onMusic?: () => void;
  /** SiLoteri changed (draw settled or opened, GAM-02): re-read it. Optional until the panel exists. */
  onLottery?: () => void;
  /** A pet battle of the room changed (GAM-11): re-read it. */
  onBattle?: () => void;
  /** The room's xì dách table changed (GAM-16): re-read it. */
  onXidach?: () => void;
  /** A tug-of-war play of the room started or ended (GAM-21): re-read the machines. */
  onTug?: () => void;
  /** Every time the stream becomes live: refetch once to cover signals missed while it was down. */
  onReady: () => void;
};

export const kindOf = (data: string): RoomSignalKind | null => {
  try {
    const k = (JSON.parse(data) as { kind?: unknown } | null)?.kind;
    return ROOM_SIGNAL_KINDS.find((x) => x === k) ?? null;
  } catch {
    return null;
  }
};

/** Each signal kind calls its own handler. */
export function dispatchSignal(kind: RoomSignalKind, h: Handlers) {
  if (kind === "presence") h.onPresence();
  else if (kind === "chat") h.onChat();
  else if (kind === "positions") h.onPositions();
  else if (kind === "emotes") h.onEmotes();
  else if (kind === "music") h.onMusic?.();
  else if (kind === "lottery") h.onLottery?.();
  else if (kind === "battle") h.onBattle?.();
  else if (kind === "xidach") h.onXidach?.();
  else if (kind === "tug") h.onTug?.();
}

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
      onSignal: (kind) => dispatchSignal(kind, latest.current),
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
