import { describe, expect, it } from "vitest";
import { apiErrorMessage } from "../copy/api";
import { missionsCopy } from "../copy/missions";
import {
  claimErrorAction,
  closeErrorAction,
  formErrorAction,
  refusalPlacement,
  settleDecide,
  withdrawErrorAction,
} from "./missions-errors";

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

describe("formErrorAction", () => {
  it("invalid_mission goes inline at each field; without a field it is general", () => {
    for (const field of ["title", "description", "link", "maxClaimants", "dueDate"] as const) {
      expect(formErrorAction({ code: "invalid_mission", field })).toEqual({
        kind: "inline",
        field,
        text: missionsCopy.form.errors[field],
      });
    }
    expect(formErrorAction({ code: "invalid_mission" })).toEqual({
      kind: "inline",
      text: apiErrorMessage("invalid_mission"),
    });
  });
  it("invalid_points and grant_limit land at the reward; the cap is named", () => {
    expect(formErrorAction({ code: "invalid_points" })).toMatchObject({
      kind: "inline",
      field: "reward",
    });
    expect(formErrorAction({ code: "grant_limit", cap: 50 })).toEqual({
      kind: "inline",
      field: "reward",
      text: "Up to 50 cookies per mission",
    });
    expect(formErrorAction({ code: "grant_limit" })).toEqual({
      kind: "inline",
      field: "reward",
      text: apiErrorMessage("grant_limit"),
    });
  });
  it("mission_closed and not_found reload; no_linked_member, not_allowed, invalid_request are inline", () => {
    expect(formErrorAction({ code: "mission_closed" })).toEqual({
      kind: "reload",
      text: missionsCopy.errors.formClosed,
    });
    expect(formErrorAction({ code: "not_found" })).toEqual({
      kind: "reload",
      text: missionsCopy.errors.gone,
    });
    expect(formErrorAction({ code: "no_linked_member" })).toEqual({
      kind: "inline",
      text: missionsCopy.errors.noLinkedMember,
    });
    expect(formErrorAction({ code: "not_allowed" })).toEqual({
      kind: "inline",
      text: missionsCopy.errors.notAllowed,
    });
    for (const code of ["invalid_request", "nope"]) {
      expect(formErrorAction({ code })).toEqual({ kind: "inline", text: apiErrorMessage(code) });
    }
  });
  it("points_off is its own action", () => {
    expect(formErrorAction({ code: "points_off" })).toEqual({ kind: "points-off" });
  });
});

describe("closeErrorAction", () => {
  it("not_found reloads, not_allowed is inline, points_off, unknown falls back", () => {
    expect(closeErrorAction({ code: "not_found" })).toEqual({
      kind: "reload",
      text: missionsCopy.errors.gone,
    });
    expect(closeErrorAction({ code: "not_allowed" })).toEqual({
      kind: "inline",
      text: missionsCopy.errors.notAllowed,
    });
    expect(closeErrorAction({ code: "points_off" })).toEqual({ kind: "points-off" });
    expect(closeErrorAction({ code: "zzz" })).toEqual({
      kind: "inline",
      text: apiErrorMessage("zzz"),
    });
  });
});

describe("settleDecide", () => {
  const report = {
    decision: "approve" as const,
    requested: 1,
    done: [],
    skipped: [],
    remaining: null,
  };
  it("a report passes through", () => {
    expect(settleDecide({ ok: true, value: report })).toEqual({ kind: "report", report });
  });
  it("invalid_reason -> inline at the note, nothing written", () => {
    expect(settleDecide({ ok: false, code: "invalid_reason", status: 422 })).toEqual({
      kind: "error",
      text: missionsCopy.decide.noteError,
      field: "note",
      written: false,
    });
  });
  it("not_allowed, not_found and invalid_request write nothing", () => {
    const a = settleDecide({ ok: false, code: "not_allowed", status: 409 });
    expect(a).toMatchObject({ text: missionsCopy.errors.notAllowed, written: false });
    const b = settleDecide({ ok: false, code: "not_found", status: 404 });
    expect(b).toMatchObject({ text: missionsCopy.errors.gone, written: false });
    const c = settleDecide({ ok: false, code: "invalid_request", status: 422 });
    expect(c).toMatchObject({ text: apiErrorMessage("invalid_request"), written: false });
  });
  it("points_off -> points-off", () => {
    expect(settleDecide({ ok: false, code: "points_off", status: 409 })).toEqual({
      kind: "points-off",
    });
  });
  it("no status or 500 -> written (the lists refresh); a 403 is not", () => {
    expect(settleDecide({ ok: false, code: "unavailable", status: null })).toMatchObject({
      written: true,
    });
    expect(settleDecide({ ok: false, code: "internal", status: 500 })).toMatchObject({
      written: true,
    });
    expect(settleDecide({ ok: false, code: "forbidden", status: 403 })).toMatchObject({
      text: apiErrorMessage("forbidden"),
      written: false,
    });
  });
});
