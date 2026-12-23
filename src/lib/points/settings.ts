/** Points settings (PTS-02, OQ-136, OQ-137, OQ-146). No stored row = feature off with these defaults. */
export type PointsSettings = {
  enabled: boolean;
  /** First check-in rule (PTS-04, D180): pays the first check-in of a work date, whatever the time. */
  checkinOn: boolean;
  checkinPoints: number;
  checkinEarlyOn: boolean;
  checkinEarlyPoints: number;
  deviceReturnOnTimeOn: boolean;
  deviceReturnOnTimePoints: number;
  profileCompleteOn: boolean;
  profileCompletePoints: number;
  /** Minutes after 00:00 UTC+7; 540 = 09:00. */
  checkinCutoffMinutes: number;
  kudosPoints: number;
  kudosWeeklyBudget: number;
  kudosPairLimit: number;
  managerGrantCap: number;
  /** Per UTC+7 ISO week (D209); stored in the column `manager_monthly_budget`. */
  managerWeeklyBudget: number;
  adminGrantCap: number;
  /** Lounge music prices in cookies (PTS-12, D182); 0 = free. */
  musicUploadPrice: number;
  musicQueuePrice: number;
  musicSkipPrice: number;
  /** The ranking page shows the event boards instead of the normal ones (PTS-08, D241). */
  eventRankingOn: boolean;
};

/** Equal to the column defaults of `points_settings` (a DB test checks it). */
export const POINTS_DEFAULTS: PointsSettings = {
  enabled: false,
  checkinOn: false,
  checkinPoints: 2,
  checkinEarlyOn: true,
  checkinEarlyPoints: 5,
  deviceReturnOnTimeOn: true,
  deviceReturnOnTimePoints: 5,
  profileCompleteOn: true,
  profileCompletePoints: 5,
  checkinCutoffMinutes: 540,
  kudosPoints: 5,
  kudosWeeklyBudget: 3,
  kudosPairLimit: 2,
  managerGrantCap: 50,
  managerWeeklyBudget: 300,
  adminGrantCap: 500,
  musicUploadPrice: 1,
  musicQueuePrice: 1,
  musicSkipPrice: 2,
  eventRankingOn: false,
};

/** Settings key -> `points_settings` column. */
export const POINTS_SETTINGS_COLUMNS: Record<keyof PointsSettings, string> = {
  enabled: "enabled",
  checkinOn: "checkin_on",
  checkinPoints: "checkin_points",
  checkinEarlyOn: "checkin_early_on",
  checkinEarlyPoints: "checkin_early_points",
  deviceReturnOnTimeOn: "device_return_on_time_on",
  deviceReturnOnTimePoints: "device_return_on_time_points",
  profileCompleteOn: "profile_complete_on",
  profileCompletePoints: "profile_complete_points",
  checkinCutoffMinutes: "checkin_cutoff_minutes",
  kudosPoints: "kudos_points",
  kudosWeeklyBudget: "kudos_weekly_budget",
  kudosPairLimit: "kudos_pair_limit",
  managerGrantCap: "manager_grant_cap",
  managerWeeklyBudget: "manager_monthly_budget",
  adminGrantCap: "admin_grant_cap",
  musicUploadPrice: "music_upload_price",
  musicQueuePrice: "music_queue_price",
  musicSkipPrice: "music_skip_price",
  eventRankingOn: "event_ranking_on",
};

/** The two keys added by SIM-191; a PUT may omit both (previous clients). */
export const CHECKIN_RULE_KEYS = ["checkinOn", "checkinPoints"] as const;

/** The three music price keys (SIM-197); a PUT sends all three or none (previous clients). */
export const MUSIC_PRICE_KEYS = ["musicUploadPrice", "musicQueuePrice", "musicSkipPrice"] as const;
/** 0 = free (PTS-12), so not `POINTS_VALUE_MIN`. */
export const MUSIC_PRICE_MIN = 0;
export const MUSIC_PRICE_MAX = 1000;

export const POINTS_VALUE_MIN = 1;
export const POINTS_VALUE_MAX = 1000;
export const CUTOFF_STEP_MINUTES = 15;

/** The Postgres `integer` ceiling: the only upper bound of the limit settings (D209). */
export const SETTINGS_INT_MAX = 2147483647;
/** The limit settings (D209): whole numbers from their lower bound to `SETTINGS_INT_MAX`. */
export const LIMIT_KEYS = [
  "kudosWeeklyBudget",
  "kudosPairLimit",
  "managerGrantCap",
  "managerWeeklyBudget",
  "adminGrantCap",
] as const;
export const LIMIT_MIN: Record<(typeof LIMIT_KEYS)[number], number> = {
  kudosWeeklyBudget: 0,
  kudosPairLimit: 1,
  managerGrantCap: 1,
  managerWeeklyBudget: 0,
  adminGrantCap: 1,
};

/** Deprecated JSON name of `managerWeeklyBudget` (before D209); accepted on PUT and echoed on GET until a contract ticket. */
export const LEGACY_BUDGET_KEY = "managerMonthlyBudget";

/** The settings view plus the deprecated `managerMonthlyBudget` alias (same value) for tabs loaded before the rename. */
export function withLegacyBudgetKey<T extends { managerWeeklyBudget: number }>(
  view: T,
): T & { managerMonthlyBudget: number } {
  return { ...view, [LEGACY_BUDGET_KEY]: view.managerWeeklyBudget } as T & {
    managerMonthlyBudget: number;
  };
}

/** Maps a `points_settings` row (snake_case columns) to settings; no row = the defaults (a fresh copy). */
export function pointsSettingsFromRow(row: Record<string, unknown> | undefined): PointsSettings {
  if (!row) return { ...POINTS_DEFAULTS };
  const out: Record<string, unknown> = {};
  for (const [key, col] of Object.entries(POINTS_SETTINGS_COLUMNS)) out[key] = row[col];
  return out as PointsSettings;
}
