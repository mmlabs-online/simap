"use client";

import { useEffect, useRef, useState } from "react";
import { serverNowMs } from "@/lib/lottery/clock";
import { xidachScene, type XidachScene } from "@/lib/xidach/scene";
import type { RoomXidachSnapshot } from "../xidach/useRoomXidach";

/**
 * What the map shows of a room read: the same object while nothing shown changes, so the cards are not painted again,
 * and null once the reveal is over, also without a new read. A tab shown again is brought up to date.
 */
export function useXidachScene(snapshot: RoomXidachSnapshot | null): XidachScene | null {
  const [tick, setTick] = useState(0);
  const kept = useRef<XidachScene | null>(null);
  const next = snapshot
    ? xidachScene(snapshot.state, serverNowMs(snapshot.clock, performance.now()))
    : null;
  if (next?.key !== kept.current?.key) kept.current = next;
  const scene = kept.current;
  const until = scene?.phase === "finished" ? scene.until : null;
  const clock = snapshot?.clock;
  useEffect(() => {
    if (!clock || until === null) return;
    // A little late, so a timer that fires early does not find the same moment again.
    const wait = Math.max(0, until - serverNowMs(clock, performance.now())) + 10;
    const id = setTimeout(() => setTick((n) => n + 1), wait);
    return () => clearTimeout(id);
  }, [clock, until, tick]);
  useEffect(() => {
    if (!snapshot) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") setTick((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [snapshot]);
  return scene;
}
