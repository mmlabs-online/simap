"use client";

import { useEffect, useState } from "react";
import { retryLeftS } from "@/lib/chat/composer";

/** One-second tick while a deadline runs; null without one and once it is reached. */
export function useSecondsLeft(lockedUntil: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (lockedUntil === null) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [lockedUntil]);
  if (lockedUntil === null) return null;
  const left = retryLeftS(lockedUntil, now);
  return left > 0 ? left : null;
}
