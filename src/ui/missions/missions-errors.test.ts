import { describe, expect, it } from "vitest";
import { apiErrorMessage } from "../copy/api";
import { missionsCopy } from "../copy/missions";
import { claimErrorAction, refusalPlacement, withdrawErrorAction } from "./missions-errors";

describe("claimErrorAction", () => {
  it("mission_closed, already_claimed and not_found reload with their copy", () => {
    expect(claimErrorAction({ code: "mission_closed" })).toEqual({
      kind: "reload",
      text: missionsCopy.errors.claimReload,
    });
    expect(claimErrorAction({ code: "already_claimed" })).toEqual({
      kind: "reload",
      text: missionsCopy.errors.alreadyClaimed,
    });
    expect(claimErrorAction({ code: "not_found" })).toEqual({
      kind: "reload",
      text: missionsCopy.errors.gone,
    });
  });
  it("own_mission, no_linked_member and member_not_assignable are inline", () => {
    expect(claimErrorAction({ code: "own_mission" })).toEqual({
      kind: "inline",
      text: missionsCopy.errors.ownMission,
    });
    expect(claimErrorAction({ code: "no_linked_member" })).toEqual({
      kind: "inline",
      text: missionsCopy.errors.noLinkedMember,
    });
    expect(claimErrorAction({ code: "member_not_assignable" })).toEqual({
      kind: "inline",
      text: missionsCopy.errors.notAssignable,
    });
  });
  it("points_off -> points-off; forbidden and an unknown code -> inline apiErrorMessage", () => {
    expect(claimErrorAction({ code: "points_off" })).toEqual({ kind: "points-off" });
    for (const code of ["forbidden", "totally_new"]) {
      expect(claimErrorAction({ code })).toEqual({ kind: "inline", text: apiErrorMessage(code) });
    }
  });
});

describe("withdrawErrorAction", () => {
  it("claim_not_pending and not_found reload", () => {
    expect(withdrawErrorAction({ code: "claim_not_pending" })).toEqual({
      kind: "reload",
      text: missionsCopy.errors.claimDecided,
    });
    expect(withdrawErrorAction({ code: "not_found" })).toEqual({
      kind: "reload",
      text: missionsCopy.errors.gone,
    });
  });
  it("points_off, no_linked_member and the fallback", () => {
    expect(withdrawErrorAction({ code: "points_off" })).toEqual({ kind: "points-off" });
    expect(withdrawErrorAction({ code: "no_linked_member" }).kind).toBe("inline");
    expect(withdrawErrorAction({ code: "internal" })).toEqual({
      kind: "inline",
      text: apiErrorMessage("internal"),
    });
  });
});

describe("refusalPlacement", () => {
  it("a reload text goes to the tab-level notice only (the card may be gone after the refresh)", () => {
    for (const a of [
      claimErrorAction({ code: "mission_closed" }),
      claimErrorAction({ code: "not_found" }),
      withdrawErrorAction({ code: "claim_not_pending" }),
    ]) {
      if (a.kind === "points-off") throw new Error("unexpected");
      expect(refusalPlacement(a)).toEqual({ card: null, notice: a.text });
    }
  });
  it("an inline text stays on its card", () => {
    const a = claimErrorAction({ code: "own_mission" });
    if (a.kind !== "inline") throw new Error("unexpected");
    expect(refusalPlacement(a)).toEqual({ card: a.text, notice: null });
  });
});
