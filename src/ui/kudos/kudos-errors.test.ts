import { describe, expect, it } from "vitest";
import { apiErrorMessage } from "../copy/api";
import { kudosCopy } from "../copy/kudos";
import { kudosErrorAction } from "./kudos-errors";

describe("kudosErrorAction", () => {
  it("points_off closes the dialog", () => {
    expect(kudosErrorAction({ code: "points_off" }, "Lan")).toEqual({ kind: "points-off" });
  });
  it("kudos_budget is inline and zeroes the remaining", () => {
    expect(kudosErrorAction({ code: "kudos_budget", cap: 3, remaining: 0 }, "Lan")).toEqual({
      kind: "inline",
      text: kudosCopy.refusals.budget,
      remaining: 0,
    });
  });
  it("self_kudos is inline", () => {
    expect(kudosErrorAction({ code: "self_kudos" }, "Lan")).toEqual({
      kind: "inline",
      text: "You cannot send a cookie to yourself.",
    });
  });
  it("kudos_pair_limit names the member, with and without the cap", () => {
    const withCap = kudosErrorAction({ code: "kudos_pair_limit", cap: 2 }, "Lan");
    expect(withCap).toMatchObject({ kind: "inline" });
    expect(JSON.stringify(withCap)).toContain("Lan");
    expect(JSON.stringify(withCap)).toContain("2");
    const noCap = kudosErrorAction({ code: "kudos_pair_limit" }, "Lan");
    expect(JSON.stringify(noCap)).toContain("Lan");
  });
  it("member_not_assignable and not_found say the member cannot receive thanks", () => {
    for (const code of ["member_not_assignable", "not_found"]) {
      expect(kudosErrorAction({ code }, "Lan")).toEqual({
        kind: "inline",
        text: "Lan cannot receive cookies right now.",
      });
    }
  });
  it("no_linked_member and invalid_reason have their own text", () => {
    expect(kudosErrorAction({ code: "no_linked_member" }, "Lan")).toMatchObject({
      text: kudosCopy.refusals.noMember,
    });
    expect(kudosErrorAction({ code: "invalid_reason" }, "Lan")).toMatchObject({
      text: kudosCopy.refusals.reasonInvalid,
    });
  });
  it("an unknown code uses apiErrorMessage", () => {
    expect(kudosErrorAction({ code: "weird" }, "Lan")).toEqual({
      kind: "inline",
      text: apiErrorMessage("weird"),
    });
  });
});
