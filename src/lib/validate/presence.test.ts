import { describe, expect, it } from "vitest";
import { validateCheckIn, validateMove, validateMoveRoom, validateStatus } from "./presence";

const id = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";

describe("presence validators", () => {
  it("accept the single uuid key", () => {
    expect(validateCheckIn({ roomId: id })).toEqual({ ok: true, value: { roomId: id } });
    expect(validateMove({ seatId: id })).toEqual({ ok: true, value: { seatId: id } });
  });
  it("refuse non-uuid, missing, non-object and array", () => {
    expect(validateCheckIn({ roomId: "x" }).ok).toBe(false);
    expect(validateCheckIn({}).ok).toBe(false);
    expect(validateMove({ roomId: id }).ok).toBe(false);
    expect(validateCheckIn(null).ok).toBe(false);
    expect(validateCheckIn("x").ok).toBe(false);
    expect(validateMove([id]).ok).toBe(false);
  });
  it("a time or any extra key is refused", () => {
    expect(validateCheckIn({ roomId: id, checkedInAt: "2026-01-01T00:00:00Z" })).toEqual({
      ok: false,
      field: "checkedInAt",
    });
    expect(validateMove({ seatId: id, x: 1 }).ok).toBe(false);
  });
});

describe("validateMoveRoom", () => {
  it("accepts one uuid roomId and refuses everything else", () => {
    expect(validateMoveRoom({ roomId: id })).toEqual({ ok: true, value: { roomId: id } });
    expect(validateMoveRoom({ roomId: id, x: 1 }).ok).toBe(false);
    expect(validateMoveRoom({}).ok).toBe(false);
    expect(validateMoveRoom({ roomId: "x" }).ok).toBe(false);
    expect(validateMoveRoom([id]).ok).toBe(false);
    expect(validateMoveRoom(null).ok).toBe(false);
  });
});

describe("validateStatus", () => {
  it("accepts the four new keys and null; refuses meeting/lunch/focus and others", () => {
    for (const v of ["meeting", "lunch", "focus", "in call"]) {
      expect(validateStatus({ status: v })).toEqual({ ok: false, field: "status" });
    }
    for (const k of ["busy", "in_call", "chill", "need_help", null]) {
      expect(validateStatus({ status: k })).toEqual({ ok: true, value: { status: k } });
    }
  });
  it('"Busy", "away", "", 1, true, {} -> field status', () => {
    for (const v of ["Busy", "away", "", 1, true, {}]) {
      expect(validateStatus({ status: v })).toEqual({ ok: false, field: "status" });
    }
  });
  it("non-object, array, missing key, extra key -> field body", () => {
    for (const b of [null, "busy", ["busy"], {}, { status: "busy", x: 1 }, { x: "busy" }]) {
      expect(validateStatus(b)).toEqual({ ok: false, field: "body" });
    }
  });
});
