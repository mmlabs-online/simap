import { LOTTERY_INTERVALS, TWO_DIGIT_PRIZE_MAX } from "@/lib/lottery/types";

/** The Admin-editable SiLoteri settings (GAM-01). There is no ticket-cap setting (OQ-257). */
export type LotterySettings = {
  enabled: boolean;
  /** Draw interval in minutes, 1-1440 (D222). */
  intervalMinutes: number;
  ticketPrice: number;
  startingJackpot: number;
  showWinnerNames: boolean;
  /** Cookies paid per 2-digit ticket; 0 = no 2-digit prize (D219). */
  twoDigitPrize: number;
};

/** API key -> `lottery_settings` column. `carried_jackpot` is engine state and never listed here. */
export const LOTTERY_SETTINGS_COLUMNS: Record<keyof LotterySettings, string> = {
  enabled: "enabled",
  intervalMinutes: "interval_minutes",
  ticketPrice: "ticket_price",
  startingJackpot: "starting_jackpot",
  showWinnerNames: "show_winner_names",
  twoDigitPrize: "two_digit_prize",
};

/**
 * The `select` list for `LOTTERY_SETTINGS_COLUMNS`: the interval is `draw_interval_minutes`, else the old hours
 * column × 60 (GAM-02 *Migration*).
 */
export const LOTTERY_SETTINGS_SELECT = Object.entries(LOTTERY_SETTINGS_COLUMNS)
  .map(([key, col]) =>
    key === "intervalMinutes"
      ? "coalesce(draw_interval_minutes, draw_interval_hours * 60)::int as interval_minutes"
      : col,
  )
  .join(", ");

/** No row = off with these values (OQ-263). */
export const LOTTERY_SETTINGS_DEFAULTS: LotterySettings = {
  enabled: false,
  intervalMinutes: 240,
  ticketPrice: 10,
  startingJackpot: 1000,
  showWinnerNames: true,
  twoDigitPrize: 100,
};

/** Inclusive ranges (OQ-277). */
export const LOTTERY_RANGES = {
  ticketPrice: [1, 1000],
  startingJackpot: [0, 100_000],
  twoDigitPrize: [0, TWO_DIGIT_PRIZE_MAX],
} as const;

export type LotterySettingsField =
  | "drawInterval"
  | "ticketPrice"
  | "startingJackpot"
  | "twoDigitPrize";

/** The value to keep in the old `draw_interval_hours` column for a minute interval, or null when it is not an old allowed value. */
export function legacyHoursFor(minutes: number): number | null {
  const h = minutes / 60;
  return (LOTTERY_INTERVALS as readonly number[]).includes(h) ? h : null;
}

type SettingsRow = Record<string, unknown> | undefined;

/** Maps a `lottery_settings` row (selected with `LOTTERY_SETTINGS_COLUMNS`) to settings; no row = defaults. */
export function lotterySettingsFromRow(row: SettingsRow): LotterySettings {
  if (!row) return { ...LOTTERY_SETTINGS_DEFAULTS };
  const out = { ...LOTTERY_SETTINGS_DEFAULTS } as Record<string, unknown>;
  for (const [key, col] of Object.entries(LOTTERY_SETTINGS_COLUMNS)) out[key] = row[col];
  return out as LotterySettings;
}

/** `GET`/`PUT /api/lottery/settings` response (Admin only). Counts only: never the number, salt or who bought. */
export type LotteryAdminView = {
  settings: LotterySettings;
  pointsOn: boolean;
  draw: { drawNo: number; drawAt: string; jackpot: number; ticketsSold: number } | null;
  kiosk: { roomCode: string; roomName: string; roomDisabled: boolean } | null;
};
