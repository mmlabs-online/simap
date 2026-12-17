import { TWO_DIGIT_PRIZE_MAX } from "./types";

/**
 * Validates the 2-digit prize copied into a new draw before the INSERT, so a bad value never reaches a pg CHECK whose
 * DETAIL would hold the draw's number and salt (R3). The message is fixed and carries no value.
 */
export function checkOpenValues(prize: unknown): number {
  if (
    typeof prize !== "number" ||
    !Number.isInteger(prize) ||
    prize < 0 ||
    prize > TWO_DIGIT_PRIZE_MAX
  ) {
    throw new Error("lottery_open_invalid_values");
  }
  return prize;
}
