/** Ledger sources (PTS-01); the same list, in the same order, as `points_ledger_source_check`. */
export const POINTS_SOURCES = [
  "checkin",
  "checkin_early",
  "device_return_on_time",
  "profile_complete",
  "mission",
  "kudos",
  "grant",
  "reversal",
  "purchase",
] as const;

export type PointsSource = (typeof POINTS_SOURCES)[number];

/** Sources whose row stores only the work date: `ref` is the date and the check-in time is never returned (PTS-04, OQ-193). */
export const WORK_DATE_SOURCES: readonly PointsSource[] = ["checkin", "checkin_early"];

export function isWorkDateSource(source: string): boolean {
  return (WORK_DATE_SOURCES as readonly string[]).includes(source);
}

/** Sources that count as earned: every source except `purchase`. */
export const EARNING_SOURCES: readonly PointsSource[] = POINTS_SOURCES.filter(
  (s) => s !== "purchase",
);
