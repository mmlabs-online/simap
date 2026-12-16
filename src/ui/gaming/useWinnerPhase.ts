"use client";

import { useEffect, useState } from "react";
import { serverNowMs, type ServerClock } from "@/lib/lottery/clock";
import type { KioskMoment } from "@/lib/lottery/kiosk-view";
import { phaseDelay } from "@/lib/lottery/winner-moment";

/**
 * The winner moment's phase (GAM-04): "roll" until `t0 + ROLL_MS` on the server clock, then "bubble"; null without a
 * moment. One timer for the flip, none under reduced motion (the bubble starts at once). The moment itself ends at
 * `momentEnd` (`useKioskMoment`), so the effects leave with it.
 */
export function useWinnerPhase(
  moment: KioskMoment | null,
  clock: ServerClock | null,
  reduced: boolean,
): "roll" | "bubble" | null {
  const [phase, setPhase] = useState<"roll" | "bubble" | null>(null);
  useEffect(() => {
    if (!moment || !clock) {
      setPhase(null);
      return;
    }
    const wait = phaseDelay(moment, serverNowMs(clock, performance.now()), reduced);
    if (wait === 0) {
      setPhase("bubble");
      return;
    }
    setPhase("roll");
    const id = setTimeout(() => setPhase("bubble"), wait);
    return () => clearTimeout(id);
    // The flip is fixed by the moment; a later snapshot only re-reads the same server time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moment, reduced]);
  return moment ? phase : null;
}
