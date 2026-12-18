import { earnMonthUtc7 } from "@/lib/points/month";

const OFFSET_MS = 7 * 3600_000;
const DAY_MS = 24 * 3600_000;

export type WeekWindow = {
  /** The UTC+7 Monday of the ISO week, `YYYY-MM-DD` (the `kudos.week` value). */
  weekStart: string;
  /** Monday 00:00 UTC+7 as an ISO instant, inclusive. */
  from: string;
  /** The next Monday 00:00 UTC+7 as an ISO instant, exclusive. */
  to: string;
};

/** The UTC+7 ISO week (Monday to Sunday) of an instant (D209). Fixed offset, no DST (D35). Throws on an invalid Date. */
export function weekWindowUtc7(now: Date): WeekWindow {
  const t = now.getTime();
  if (Number.isNaN(t)) throw new RangeError("weekWindowUtc7: invalid Date");
  const local = new Date(t + OFFSET_MS);
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const monday = dayStart - ((local.getUTCDay() + 6) % 7) * DAY_MS;
  return {
    weekStart: new Date(monday).toISOString().slice(0, 10),
    from: new Date(monday - OFFSET_MS).toISOString(),
    to: new Date(monday + 7 * DAY_MS - OFFSET_MS).toISOString(),
  };
}

/** The one or two UTC+7 earn months (`YYYY-MM-01`) the week of `now` touches; a prefilter for the ledger index. */
export function weekEarnMonthsUtc7(now: Date): string[] {
  const w = weekWindowUtc7(now);
  const first = earnMonthUtc7(new Date(w.from));
  const last = earnMonthUtc7(new Date(new Date(w.to).getTime() - 1));
  return first === last ? [first] : [first, last];
}

/** `date` (`YYYY-MM-DD`) plus `n` days, done on UTC midnights (never local time). */
export function addDaysIso(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}
