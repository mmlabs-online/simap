"use client";

import { useSyncExternalStore } from "react";
import { msToNextBand, tintBandAt, type TintBand } from "@/lib/sprites/time-tint";

/** One timer to the next band boundary (not a poll); also re-checks on `visibilitychange` (throttled or paused timers). */
export function subscribeTimeTint(onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    timer = setTimeout(() => {
      onChange();
      arm();
    }, msToNextBand(Date.now()));
  };
  const onVisible = () => {
    clearTimeout(timer);
    onChange();
    arm();
  };
  arm();
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

export const timeTintSnapshot = (): TintBand => tintBandAt(Date.now());

/** The current UTC+7 tint band; null on the server and before hydration. Independent of reduced motion. */
export function useTimeTint(): TintBand | null {
  return useSyncExternalStore(subscribeTimeTint, timeTintSnapshot, () => null);
}
