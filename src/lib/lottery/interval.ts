import { SHORT_INTERVAL_MINUTES } from "@/lib/lottery/types";

/** The draw interval is 1 minute to 24 hours (GAM-01, D222). */
export const INTERVAL_MIN = 1;
export const INTERVAL_MAX = 1440;

export const isValidIntervalMinutes = (n: number): boolean =>
  Number.isInteger(n) && n >= INTERVAL_MIN && n <= INTERVAL_MAX;

export function splitMinutes(n: number): { hours: number; minutes: number } {
  return { hours: Math.floor(n / 60), minutes: n % 60 };
}

const WHOLE = /^\d+$/;

/** Hours 0-24 and minutes 0-59 typed as text to total minutes; null when blank, not whole, out of range or total outside 1-1440. */
export function joinParts(hoursText: string, minutesText: string): number | null {
  const h = hoursText.trim();
  const m = minutesText.trim();
  if (!WHOLE.test(h) || !WHOLE.test(m)) return null;
  const hours = Number(h);
  const minutes = Number(m);
  if (hours > 24 || minutes > 59) return null;
  const total = hours * 60 + minutes;
  return isValidIntervalMinutes(total) ? total : null;
}

/** How players read the interval (GAM-01, OQ-325). */
export function intervalWording(minutes: number): string {
  const { hours, minutes: mm } = splitMinutes(minutes);
  if (mm === 0) return hours === 1 ? "every hour" : `every ${hours} hours`;
  if (minutes < 120) return minutes === 1 ? "every minute" : `every ${minutes} minutes`;
  return `every ${hours} h ${mm} min`;
}

/** Which sales-close text the Admin hint shows, and whether the result-message note shows (OQ-326). */
export function salesCloseHint(minutes: number): { closeSeconds: 10 | 60; notifyNote: boolean } {
  const short = minutes < SHORT_INTERVAL_MINUTES;
  return { closeSeconds: short ? 10 : 60, notifyNote: short };
}
