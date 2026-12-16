"use client";

import { useEffect, useState } from "react";
import { serverNowMs, type ServerClock } from "@/lib/lottery/clock";

/** The server time, ticking once a second while `active` and the tab is visible; the read's own time before the first tick. */
export function useServerNow(clock: ServerClock | null, active: boolean): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!clock || !active) {
      setNow(null);
      return;
    }
    const tick = () => {
      if (document.visibilityState === "visible") setNow(serverNowMs(clock, performance.now()));
    };
    tick();
    const id = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [clock, active]);
  return now ?? (clock ? clock.serverMs : null);
}
