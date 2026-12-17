import { isValidIntervalMinutes } from "@/lib/lottery/interval";
import {
  LOTTERY_RANGES,
  LOTTERY_SETTINGS_COLUMNS,
  type LotterySettings,
  type LotterySettingsField,
} from "@/lib/lottery/settings";

export type LotterySettingsResult =
  | { ok: true; value: LotterySettings }
  | { ok: false; kind: "body" }
  | { ok: false; kind: "field"; field: LotterySettingsField };

const KEYS = Object.keys(LOTTERY_SETTINGS_COLUMNS);

const inRange = (n: number, [min, max]: readonly [number, number]) =>
  Number.isInteger(n) && n >= min && n <= max;

/** GAM-01 / OQ-277: exactly the six settings; bad shape or type is a body error, a bad value names its field. */
export function validateLotterySettingsPut(input: unknown): LotterySettingsResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, kind: "body" };
  }
  const o = input as Record<string, unknown>;
  const own = Object.keys(o);
  if (own.length !== KEYS.length || !KEYS.every((k) => Object.hasOwn(o, k))) {
    return { ok: false, kind: "body" };
  }
  const { enabled, intervalMinutes, ticketPrice, startingJackpot, showWinnerNames, twoDigitPrize } =
    o;
  if (
    typeof enabled !== "boolean" ||
    typeof showWinnerNames !== "boolean" ||
    typeof intervalMinutes !== "number" ||
    typeof ticketPrice !== "number" ||
    typeof startingJackpot !== "number" ||
    typeof twoDigitPrize !== "number"
  ) {
    return { ok: false, kind: "body" };
  }
  if (!isValidIntervalMinutes(intervalMinutes)) {
    return { ok: false, kind: "field", field: "drawInterval" };
  }
  if (!inRange(ticketPrice, LOTTERY_RANGES.ticketPrice)) {
    return { ok: false, kind: "field", field: "ticketPrice" };
  }
  if (!inRange(startingJackpot, LOTTERY_RANGES.startingJackpot)) {
    return { ok: false, kind: "field", field: "startingJackpot" };
  }
  if (!inRange(twoDigitPrize, LOTTERY_RANGES.twoDigitPrize)) {
    return { ok: false, kind: "field", field: "twoDigitPrize" };
  }
  return {
    ok: true,
    value: {
      enabled,
      intervalMinutes,
      ticketPrice,
      startingJackpot,
      showWinnerNames,
      twoDigitPrize,
    },
  };
}
