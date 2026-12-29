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
  "music_upload",
  "music_queue",
  "music_skip",
  "music_refund",
  "lottery_ticket",
  "lottery_prize",
  "gift_sent",
  "gift_received",
  "battle_stake",
  "battle_payout",
  "battle_refund",
  "event_hold",
  "event_return",
  "xidach_hold",
  "xidach_return",
  "tug_play",
  "tug_reward",
] as const;

export type PointsSource = (typeof POINTS_SOURCES)[number];

/** Sources whose row stores only the work date: `ref` is the date and the check-in time is never returned (PTS-04, OQ-193). */
export const WORK_DATE_SOURCES: readonly PointsSource[] = ["checkin", "checkin_early"];

export function isWorkDateSource(source: string): boolean {
  return (WORK_DATE_SOURCES as readonly string[]).includes(source);
}

/** Negative spend rows (PTS-09 shop, PTS-12 music, GAM-03 SiLoteri ticket, PTS-16 cookie gift sent, GAM-22 tug-of-war fee). */
export const SPEND_SOURCES: readonly PointsSource[] = [
  "purchase",
  "music_upload",
  "music_queue",
  "music_skip",
  "lottery_ticket",
  "gift_sent",
  "tug_play",
];

/**
 * Rows that never count as earned or on the earners board: spends, their refunds, the SiLoteri prize, the three pet
 * battle sources, the two event hold sources, the two xì dách sources and the tug-of-war reward (PTS-01, PTS-12 Not
 * earnings, OQ-272, GAM-12 Not earned, D242, GAM-17 Ledger, GAM-22 Ledger). The battle, hold and xì dách sources and
 * the tug-of-war reward are not in SPEND_SOURCES, so they are not on the spenders board either.
 */
export const NOT_EARNED_SOURCES: readonly PointsSource[] = [
  ...SPEND_SOURCES,
  "music_refund",
  "lottery_prize",
  "battle_stake",
  "battle_payout",
  "battle_refund",
  "event_hold",
  "event_return",
  "xidach_hold",
  "xidach_return",
  "tug_reward",
];

/** Negative rows (`points_ledger_sign_check`). */
export const NEGATIVE_SOURCES: readonly PointsSource[] = [
  ...SPEND_SOURCES,
  "reversal",
  "battle_stake",
  "event_hold",
  "xidach_hold",
];

/** Rows a reversal may not point at (PTS-03, OQ-204; the DB trigger is the backstop). */
export const NOT_REVERSIBLE_SOURCES: readonly PointsSource[] = [...NOT_EARNED_SOURCES, "reversal"];

export function isNotReversible(source: string): boolean {
  return (NOT_REVERSIBLE_SOURCES as readonly string[]).includes(source);
}

/** Sources that count as earned: every source except those in NOT_EARNED_SOURCES. */
export const EARNING_SOURCES: readonly PointsSource[] = POINTS_SOURCES.filter(
  (s) => !NOT_EARNED_SOURCES.includes(s),
);
