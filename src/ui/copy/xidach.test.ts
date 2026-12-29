import { describe, expect, it } from "vitest";
import type { ApiErrorCode } from "@/lib/api/error";
import { apiCopy } from "./api";
import { xidachRefusalText, xidachSheetCopy } from "./xidach";

/** What opening, betting, cancelling and dealing can answer. */
const CODES: ApiErrorCode[] = [
  "not_allowed",
  "not_found",
  "invalid_range",
  "bank_too_small",
  "points_off",
  "xidach_off",
  "event_running",
  "no_table",
  "not_checked_in",
  "not_checked_in_here",
  "too_far",
  "already_playing",
  "table_busy",
  "not_enough_points",
  "too_many_rounds",
  "round_gone",
  "round_started",
  "table_full",
  "bet_out_of_range",
  "bank_limit",
  "round_has_bets",
  "no_bets",
  "too_many_xidach_requests",
  "unavailable",
];

describe("xì dách refusals", () => {
  it.each(CODES)("%s has a text of this game", (code) => {
    const text = xidachRefusalText({ code, cap: 3, retryAfterS: 90, status: 409 });
    expect(text).not.toBe(apiCopy.errors.internal);
    expect(text).not.toMatch(/kiosk|item|post a message/i);
    expect(xidachRefusalText({ code })).not.toMatch(/kiosk|item|post a message/i);
  });

  it("carries the amounts and the wait", () => {
    expect(xidachRefusalText({ code: "not_enough_points" }, { need: 1200 })).toBe(
      "You do not have enough cookies. You need 1,200.",
    );
    expect(xidachRefusalText({ code: "bank_limit", cap: 0 })).toBe("The bank is used up.");
    expect(xidachRefusalText({ code: "too_many_rounds", retryAfterS: 30 })).toContain(
      "Try again in 30 seconds.",
    );
  });

  it("tells a busy table from a lost answer", () => {
    const busy = { code: "unavailable", status: 503, retryAfterS: 1 };
    expect(xidachRefusalText(busy)).toContain("nothing changed");
    // Lost, then busy: the first try may have held the cookies.
    expect(xidachRefusalText(busy, { held: true })).toContain("held only once");
    expect(xidachRefusalText({ code: "unavailable", status: null }, { held: true })).toContain(
      "held only once",
    );
    expect(xidachRefusalText({ code: "unavailable", status: null })).toBe(
      apiCopy.errors.unavailable,
    );
  });

  it("says it is just for fun", () => {
    expect(xidachSheetCopy.fun).toBe("Just for fun. Cookies have no cash value.");
  });
});
