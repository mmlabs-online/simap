"use client";

import { useSyncExternalStore } from "react";
import { MEDIA } from "@/lib/breakpoints";

const DESKTOP = MEDIA.lg;

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(DESKTOP);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** True on a wide screen (`MEDIA.lg`). Null on the server and before hydration. */
export function useIsDesktop(): boolean | null {
  return useSyncExternalStore<boolean | null>(
    subscribe,
    () => window.matchMedia(DESKTOP).matches,
    () => null,
  );
}
