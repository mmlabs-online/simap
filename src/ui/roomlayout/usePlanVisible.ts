"use client";

import { useCallback, useEffect, useState } from "react";
import { loadPlanShown, writePlanShown } from "@/lib/plan-image/visibility";

/** The per-browser show/hide choice of the plan image; read after mount so server and first client render agree. */
export function usePlanVisible(): { shown: boolean; toggle: () => void; show: () => void } {
  const [shown, setShown] = useState(true);
  useEffect(() => setShown(loadPlanShown(() => localStorage)), []);
  const set = useCallback((next: boolean) => {
    setShown(next);
    writePlanShown(() => localStorage, next);
  }, []);
  return {
    shown,
    toggle: useCallback(() => set(!shown), [set, shown]),
    show: useCallback(() => set(true), [set]),
  };
}
