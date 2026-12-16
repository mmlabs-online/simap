import { LOTTERY_SALES_CLOSE_MS } from "./types";

const UTC7_MS = 7 * 3_600_000;

/**
 * GAM-02 *Schedule*: the first slot (aligned to 00:00 UTC+7, every `intervalHours`) that is more than the sales-close
 * lead away from `now` and strictly after `after` (the latest draw time, if any). A slot exactly one minute away is
 * skipped; missed slots are never returned.
 */
export function nextDrawAt(now: Date, intervalHours: number, after: Date | null = null): Date {
  const base = Math.max(now.getTime() + LOTTERY_SALES_CLOSE_MS, after?.getTime() ?? -Infinity);
  const interval = intervalHours * 3_600_000;
  return new Date((Math.floor((base + UTC7_MS) / interval) + 1) * interval - UTC7_MS);
}

export function salesCloseAt(drawAt: Date): Date {
  return new Date(drawAt.getTime() - LOTTERY_SALES_CLOSE_MS);
}

export function isAlignedSlot(t: Date, intervalHours: number): boolean {
  return (t.getTime() + UTC7_MS) % (intervalHours * 3_600_000) === 0;
}
