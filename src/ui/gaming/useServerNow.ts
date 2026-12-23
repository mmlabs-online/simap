"use client";

import { useEffect, useState } from "react";
import { serverNowMs, type ServerClock } from "@/lib/lottery/clock";

/**
 * The server time, ticking every `intervalMs` while `active` and the tab is visible; the read's own time before the
 * first tick of that read's clock.
 */
export function useServerNow(
  clock: ServerClock | null,
  active: boolean,
  intervalMs = 1000,
): number | null {
  // A tick belongs to its clock: a new read is never shown with the time of an older one.
  const [now, setNow] = useState<{ clock: ServerClock; ms: number } | null>(null);
  useEffect(() => {
    if (!clock || !active) {
      setNow(null);
      return;
    }
    const tick = () => {
      if (document.visibilityState === "visible") {
        setNow({ clock, ms: serverNowMs(clock, performance.now()) });
      }
    };
    tick();
    const id = setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [clock, active, intervalMs]);
  return now && now.clock === clock ? now.ms : (clock?.serverMs ?? null);
}
