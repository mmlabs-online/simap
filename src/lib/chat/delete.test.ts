import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { describe, expect, it } from "vitest";
import { canDelete, DELETE_IDLE, deleteReducer, toggleReveal, type DeleteState } from "./delete";
import type { ChatMessageDto } from "./types";

const msg = (id: string, memberId = "m2", deleted = false): ChatMessageDto => ({
  id,
  author: {
    memberId,
    displayName: "An",
    character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
    hasPhoto: false,
    photoVersion: 0,
  },
  createdAt: "2026-12-01T05:30:00.000Z",
  body: deleted ? null : "hi",
  deleted,
});

describe("canDelete", () => {
  it("follows author and Admin", () => {
    expect(canDelete({ message: msg("1", "m1"), ownMemberId: "m1", tier: "user" })).toBe(true);
    expect(canDelete({ message: msg("1"), ownMemberId: "m1", tier: "admin" })).toBe(true);
    expect(canDelete({ message: msg("1"), ownMemberId: null, tier: "admin" })).toBe(true);
    expect(canDelete({ message: msg("1"), ownMemberId: "m1", tier: "manager" })).toBe(false);
    expect(canDelete({ message: msg("1"), ownMemberId: "m1", tier: "user" })).toBe(false);
    expect(canDelete({ message: msg("1", "m1"), ownMemberId: "m1", tier: "manager" })).toBe(true);
    expect(canDelete({ message: msg("1", "m1", true), ownMemberId: "m1", tier: "admin" })).toBe(
      false,
    );
    expect(canDelete({ message: msg("1"), ownMemberId: null, tier: null })).toBe(false);
  });
});

describe("deleteReducer", () => {
  const confirming: DeleteState = { kind: "confirming", id: "1" };
  it("ask moves the confirm; cancel returns to idle with focusId", () => {
    expect(deleteReducer(DELETE_IDLE, { type: "ask", id: "1" })).toEqual(confirming);
    expect(deleteReducer(confirming, { type: "ask", id: "2" })).toEqual({
      kind: "confirming",
      id: "2",
    });
    expect(deleteReducer(confirming, { type: "cancel" })).toEqual({ kind: "idle", focusId: "1" });
  });
  it("start only from confirming or failed of the same id", () => {
    expect(deleteReducer(confirming, { type: "start", id: "1" })).toEqual({
      kind: "deleting",
      id: "1",
    });
    expect(deleteReducer(confirming, { type: "start", id: "2" })).toBe(confirming);
    expect(deleteReducer(DELETE_IDLE, { type: "start", id: "1" })).toBe(DELETE_IDLE);
    const failed: DeleteState = { kind: "failed", id: "1", code: "x" };
    expect(deleteReducer(failed, { type: "start", id: "1" })).toEqual({
      kind: "deleting",
      id: "1",
    });
  });
  it("done, fail, reset", () => {
    const deleting: DeleteState = { kind: "deleting", id: "1" };
    expect(deleteReducer(deleting, { type: "done" })).toEqual(DELETE_IDLE);
    expect(deleteReducer(deleting, { type: "fail", code: "not_allowed" })).toEqual({
      kind: "failed",
      id: "1",
      code: "not_allowed",
    });
    expect(deleteReducer(confirming, { type: "reset" })).toEqual(DELETE_IDLE);
  });
  it("gone resets when the id is deleted or missing", () => {
    expect(deleteReducer(confirming, { type: "gone", messages: [msg("1")] })).toBe(confirming);
    expect(deleteReducer(confirming, { type: "gone", messages: [msg("1", "m2", true)] })).toEqual(
      DELETE_IDLE,
    );
    expect(deleteReducer(confirming, { type: "gone", messages: [msg("2")] })).toEqual(DELETE_IDLE);
  });
});

describe("toggleReveal", () => {
  it("reveals an id when none is revealed", () => {
    expect(toggleReveal(null, "1")).toBe("1");
  });
  it("tapping the revealed id hides it (null)", () => {
    expect(toggleReveal("1", "1")).toBeNull();
  });
  it("tapping another message moves the reveal", () => {
    expect(toggleReveal("1", "2")).toBe("2");
  });
});
