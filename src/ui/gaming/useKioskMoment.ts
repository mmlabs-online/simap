"use client";

import { useEffect, useRef, useState } from "react";
import { serverNowMs } from "@/lib/lottery/clock";
import { momentEnd, nextMoment, type KioskMoment } from "@/lib/lottery/kiosk-view";
import type { LotteryStateDto } from "@/lib/lottery/types";
import type { LotterySnapshot } from "./useLotteryState";

/**
 * The draw moment of the kiosk's room (GAM-04): set when a state read brings a new result inside the 10 s window,
 * once per draw id, and cleared when the moment ends. `active` false (or no snapshot) forgets the previous state, so
 * a viewer who comes back later is a late viewer and sees the panel only.
 */
export function useKioskMoment(
  snapshot: LotterySnapshot | null,
  active: boolean,
): KioskMoment | null {
  const [moment, setMoment] = useState<KioskMoment | null>(null);
  const prev = useRef<LotteryStateDto | null>(null);
  const played = useRef<string | null>(null);

  useEffect(() => {
    if (!active || !snapshot) {
      prev.current = null;
      setMoment(null);
      return;
    }
    const ms = serverNowMs(snapshot.clock, performance.now());
    const m = nextMoment(prev.current, snapshot.state, ms, played.current);
    prev.current = snapshot.state;
    if (m) {
      played.current = m.result.id;
      setMoment(m);
    }
  }, [snapshot, active]);

  useEffect(() => {
    if (!moment || !snapshot) return;
    const wait = momentEnd(moment) - serverNowMs(snapshot.clock, performance.now());
    const id = setTimeout(() => setMoment(null), Math.max(0, wait));
    return () => clearTimeout(id);
    // The end is fixed by the moment; a later snapshot only re-reads the same server time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moment]);

  return moment;
}
