import { describe, expect, it } from "vitest";
import {
  isPresenceStatus,
  PRESENCE_STATUSES,
  toStatus,
  showStatusPicker,
  statusBySeat,
  statusKey,
  statusOutcome,
} from "./status";

describe("status", () => {
  it("PRESENCE_STATUSES has exactly four keys; isPresenceStatus accepts only them", () => {
    expect(PRESENCE_STATUSES).toEqual(["busy", "in_call", "chill", "need_help"]);
    for (const k of PRESENCE_STATUSES) expect(isPresenceStatus(k)).toBe(true);
    for (const v of ["Busy", "", null, 1, undefined]) expect(isPresenceStatus(v)).toBe(false);
  });
  it("toStatus: new keys pass; meeting, lunch, focus, '', 'Busy', null, 1 -> null", () => {
    for (const k of PRESENCE_STATUSES) expect(toStatus(k)).toBe(k);
    for (const v of ["meeting", "lunch", "focus", "", "Busy", null, 1])
      expect(toStatus(v)).toBeNull();
  });
  it("statusBySeat maps seat id -> status and skips null; statusKey changes on a status-only change", () => {
    const a = [
      { seatId: "s1", status: "busy" as const },
      { seatId: "s2", status: null },
    ];
    expect(statusBySeat(a)).toEqual({ s1: "busy" });
    const b = [
      { seatId: "s1", status: "chill" as const },
      { seatId: "s2", status: null },
    ];
    expect(statusKey(a)).not.toBe(statusKey(b));
    expect(statusKey(a)).toBe(statusKey([...a]));
  });
  it("showStatusPicker: true only when myRoomId equals shownRoomId (both non-null)", () => {
    expect(showStatusPicker({ myRoomId: "r", shownRoomId: "r" })).toBe(true);
    expect(showStatusPicker({ myRoomId: "r", shownRoomId: "q" })).toBe(false);
    expect(showStatusPicker({ myRoomId: null, shownRoomId: null })).toBe(false);
    expect(showStatusPicker({ myRoomId: undefined, shownRoomId: "r" })).toBe(false);
  });
  it("statusOutcome: ok -> apply; not_checked_in -> refreshMine + error; others -> error only", () => {
    expect(statusOutcome({ ok: true })).toEqual({
      apply: true,
      refreshMine: false,
      errorCode: null,
    });
    expect(statusOutcome({ ok: false, code: "not_checked_in" })).toEqual({
      apply: false,
      refreshMine: true,
      errorCode: "not_checked_in",
    });
    for (const code of ["invalid_status", "unavailable"]) {
      expect(statusOutcome({ ok: false, code })).toEqual({
        apply: false,
        refreshMine: false,
        errorCode: code,
      });
    }
  });
});
