import { describe, expect, it } from "vitest";
import { apiCopy } from "../copy/api";
import { needsReload, tugFailureWords, tugRefusal } from "./refusals";

/** Every code a start can end with: the routes of `/api/tug`, the auth wrapper and the client. */
const START = [
  "invalid_request",
  "not_found",
  "points_off",
  "tug_off",
  "event_running",
  "tug_rules_changed",
  "no_machine",
  "not_checked_in",
  "already_playing",
  "machine_busy",
  "not_allowed",
  "not_checked_in_here",
  "too_far",
  "opponent_locked",
  "not_enough_points",
  "too_many_tug_requests",
  "internal",
  "unavailable",
  "unauthenticated",
  "org_required",
  "forbidden",
  "member_deactivated",
  "org_maintenance",
];
/** Every way a result ends without one. */
const RESULT = [
  "invalid_request",
  "not_found",
  "play_closed",
  "invalid_timeline",
  "not_allowed",
  "member_deactivated",
  "unconfirmed",
  "late_start",
];
const NOT_A_MACHINE = /kiosk|\bitem\b|\bpost\b/i;

describe("refusals", () => {
  it.each(START)("a start refused with %s has words that fit the machine", (code) => {
    const text = tugRefusal(code);
    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toMatch(NOT_A_MACHINE);
    if (code !== "internal") expect(text).not.toBe(apiCopy.errors.internal);
  });

  it.each(RESULT)("a result that ends with %s has words", (code) => {
    const { title, detail } = tugFailureWords(code);
    expect(title).not.toBe(apiCopy.errors.internal);
    expect(`${title} ${detail ?? ""}`).not.toMatch(NOT_A_MACHINE);
  });

  it("has its own words where the API's do not fit", () => {
    expect(tugRefusal("too_far")).toBe("Walk up to the machine.");
    expect(tugRefusal("not_checked_in")).toBe("Check in to this room to play.");
    expect(tugRefusal("not_checked_in_here")).toBe("Check in to this room to play.");
    expect(tugRefusal("not_found")).toBe("This machine is no longer available.");
    expect(tugRefusal("already_playing")).toBe("Your last match is not over yet.");
    expect(tugRefusal("already_playing", 9)).toBe(
      "Your last match is not over yet. Try again in 9 s.",
    );
    expect(tugFailureWords("not_found").title).toBe(
      "We could not find this match. Check your cookie history.",
    );
    expect(tugFailureWords("play_closed").detail).toBe("The fee is not returned.");
  });

  it("offers a reload for old game rules only", () => {
    expect([...START, ...RESULT].filter(needsReload)).toEqual(["tug_rules_changed"]);
  });
});
