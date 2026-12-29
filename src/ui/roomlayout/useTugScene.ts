"use client";

import { useEffect, useRef, useState } from "react";
import { serverNowMs } from "@/lib/lottery/clock";
import { tugMapScene, type TugMapScene } from "@/lib/tug/map-scene";
import type { RoomTugSnapshot } from "../tug/useRoomTug";

/**
 * What the map shows of the tug-of-war read: the same object while nothing shown changes, brought up to date at its
 * next end time on the server's clock and when the tab is shown again.
 */
export function useTugScene(snapshot: RoomTugSnapshot | null): TugMapScene | null {
  const [tick, setTick] = useState(0);
  const kept = useRef<TugMapScene | null>(null);
  const next = snapshot
    ? tugMapScene(snapshot.state, serverNowMs(snapshot.clock, performance.now()))
    : null;
  if (next?.key !== kept.current?.key) kept.current = next;
  const nextAt = next?.nextAt ?? null;
  const clock = snapshot?.clock;
  useEffect(() => {
    if (!clock || nextAt === null) return;
    // A little late, so a timer that fires early does not find the same moment again.
    const wait = Math.max(0, nextAt - serverNowMs(clock, performance.now())) + 10;
    const id = setTimeout(() => setTick((n) => n + 1), wait);
    return () => clearTimeout(id);
  }, [clock, nextAt, tick]);
  const on = snapshot?.state.enabled === true;
  useEffect(() => {
    if (!on) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") setTick((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [on]);
  return kept.current;
}
