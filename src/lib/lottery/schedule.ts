import {
  LOTTERY_SALES_CLOSE_MS,
  LOTTERY_SALES_CLOSE_SHORT_MS,
  SHORT_INTERVAL_MINUTES,
} from "./types";

const MINUTE_MS = 60_000;

/** GAM-02 *Schedule* (D222): sales close 10 s before the draw under 10 minutes, else 1 minute before. */
export function salesCloseMs(intervalMinutes: number): number {
  return intervalMinutes < SHORT_INTERVAL_MINUTES
    ? LOTTERY_SALES_CLOSE_SHORT_MS
    : LOTTERY_SALES_CLOSE_MS;
}

export function salesCloseAt(drawAt: Date, intervalMinutes: number): Date {
  return new Date(drawAt.getTime() - salesCloseMs(intervalMinutes));
}

/** Rounds up to the next whole minute; an exact whole minute stays (OQ-321). */
export function ceilToMinute(t: Date): Date {
  return new Date(Math.ceil(t.getTime() / MINUTE_MS) * MINUTE_MS);
}

/**
 * GAM-02 *Schedule*: the draw time is `anchor + k × interval` with k >= 1: the first slot strictly after `after` (the
 * latest draw time, if any) and more than the sales-close window away from `now`. Missed slots are never returned.
 */
export function nextDrawAt(p: {
  now: Date;
  anchor: Date;
  intervalMinutes: number;
  after?: Date | null;
}): Date {
  const interval = p.intervalMinutes * MINUTE_MS;
  const base = Math.max(
    p.now.getTime() + salesCloseMs(p.intervalMinutes),
    p.after?.getTime() ?? -Infinity,
  );
  const k = Math.max(1, Math.floor((base - p.anchor.getTime()) / interval) + 1);
  return new Date(p.anchor.getTime() + k * interval);
}

/**
 * The anchor the engine counts from: the stored one; a row without one (written before the anchor existed) continues
 * from its latest draw, so existing draw times do not move; with no draw at all, from now rounded up.
 */
export function effectiveAnchor(anchor: Date | null, after: Date | null, now: Date): Date {
  return anchor ?? after ?? ceilToMinute(now);
}

/**
 * The anchor to store when SiLoteri settings are saved, or null to leave it as it is. Turning SiLoteri on, or an
 * interval change while it is on, anchors on the draw still selling (it keeps its time) or else on the save moment
 * rounded up (OQ-321).
 */
export function anchorOnSave(p: {
  enabling: boolean;
  intervalChanged: boolean;
  enabledAfter: boolean;
  sellingDrawAt: Date | null;
  now: Date;
}): Date | null {
  if (p.enabling || (p.enabledAfter && p.intervalChanged))
    return p.sellingDrawAt ?? ceilToMinute(p.now);
  return null;
}
