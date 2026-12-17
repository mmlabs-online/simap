import { describe, expect, it } from "vitest";
import { apiErrorMessage } from "../copy/api";
import { bulkGrantErrorAction, grantErrorAction, reverseErrorAction } from "./points-errors";

describe("grantErrorAction", () => {
  it("grant_limit per_grant and weekly carry the cap and the remaining budget", () => {
    expect(
      grantErrorAction({ code: "grant_limit", limit: "per_grant", cap: 50, remaining: 250 }),
    ).toEqual({
      kind: "inline",
      text: "A single grant can be at most 50 cookies.",
      remaining: 250,
    });
    expect(
      grantErrorAction({ code: "grant_limit", limit: "per_grant", cap: 500, remaining: null }),
    ).toEqual({ kind: "inline", text: "A single grant can be at most 500 cookies." });
    expect(
      grantErrorAction({ code: "grant_limit", limit: "weekly", cap: 50, remaining: 10 }),
    ).toEqual({
      kind: "inline",
      text: "Over your weekly budget. 10 cookies left this week.",
      remaining: 10,
    });
    expect(
      grantErrorAction({ code: "grant_limit", limit: "monthly", cap: 50, remaining: null }),
    ).toEqual({ kind: "inline", text: "Over your weekly budget." });
  });

  it("maps the other codes", () => {
    for (const code of [
      "self_grant",
      "member_not_assignable",
      "invalid_points",
      "invalid_reason",
    ]) {
      expect(grantErrorAction({ code })).toEqual({ kind: "inline", text: apiErrorMessage(code) });
    }
    expect(grantErrorAction({ code: "points_off" })).toEqual({ kind: "points-off" });
    expect(grantErrorAction({ code: "not_found" })).toEqual({ kind: "gone" });
    expect(grantErrorAction({ code: "weird" })).toEqual({
      kind: "inline",
      text: apiErrorMessage("weird"),
    });
  });
});

describe("reverseErrorAction", () => {
  it("reloads on already_reversed, not_reversible and not_found", () => {
    for (const code of ["already_reversed", "not_reversible", "not_found"]) {
      expect(reverseErrorAction({ code }).kind).toBe("reload");
    }
    expect(reverseErrorAction({ code: "invalid_reason" })).toEqual({
      kind: "inline",
      text: apiErrorMessage("invalid_reason"),
    });
    expect(reverseErrorAction({ code: "points_off" })).toEqual({ kind: "points-off" });
  });
});

describe("bulkGrantErrorAction", () => {
  it("maps the bulk refusals", () => {
    expect(
      bulkGrantErrorAction({ code: "grant_limit", limit: "per_grant", cap: 500, remaining: null }),
    ).toEqual({ kind: "inline", text: "A single grant can be at most 500 cookies." });
    expect(bulkGrantErrorAction({ code: "points_off" })).toEqual({ kind: "points-off" });
    expect(bulkGrantErrorAction({ code: "bulk_empty" })).toEqual({
      kind: "inline",
      text: "Select at least one member.",
    });
    expect(bulkGrantErrorAction({ code: "bulk_too_many" })).toEqual({
      kind: "inline",
      text: "Select at most 1,000 members.",
    });
    for (const code of ["not_allowed", "invalid_reason", "unavailable", "not_found"]) {
      expect(bulkGrantErrorAction({ code })).toEqual({
        kind: "inline",
        text: apiErrorMessage(code),
      });
    }
  });
});
