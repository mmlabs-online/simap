import { LOTTERY_INTERVALS, TWO_DIGIT_PRIZE_MAX } from "@/lib/lottery/types";

/** The Admin-editable SiLoteri settings (GAM-01). There is no ticket-cap setting (OQ-257). */
export type LotterySettings = {
  enabled: boolean;
  intervalHours: number;
  ticketPrice: number;
  startingJackpot: number;
  showWinnerNames: boolean;
  /** Cookies paid per 2-digit ticket; 0 = no 2-digit prize (D219). */
  twoDigitPrize: number;
};

/** API key -> `lottery_settings` column. `carried_jackpot` is engine state and never listed here. */
export const LOTTERY_SETTINGS_COLUMNS: Record<keyof LotterySettings, string> = {
  enabled: "enabled",
  intervalHours: "draw_interval_hours",
  ticketPrice: "ticket_price",
  startingJackpot: "starting_jackpot",
  showWinnerNames: "show_winner_names",
  twoDigitPrize: "two_digit_prize",
};

/** No row = off with these values (OQ-263). */
export const LOTTERY_SETTINGS_DEFAULTS: LotterySettings = {
  enabled: false,
  intervalHours: 4,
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
  | "intervalHours"
  | "ticketPrice"
  | "startingJackpot"
  | "twoDigitPrize";

export const isLotteryInterval = (n: number): boolean =>
  (LOTTERY_INTERVALS as readonly number[]).includes(n);

/** The interval in minutes: `draw_interval_minutes`, else the old hours column × 60 (GAM-02 *Migration*). */
export const effectiveIntervalMinutes = (minutes: number | null, hours: number): number =>
  minutes ?? hours * 60;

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
