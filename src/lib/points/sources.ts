/** Ledger sources (PTS-01); the same list, in the same order, as `points_ledger_source_check`. */
export const POINTS_SOURCES = [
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

/** Sources that count as earned: every source except `purchase`. */
export const EARNING_SOURCES: readonly PointsSource[] = POINTS_SOURCES.filter(
  (s) => s !== "purchase",
);
