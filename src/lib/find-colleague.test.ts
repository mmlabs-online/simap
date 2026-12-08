import { describe, expect, it } from "vitest";
import type { SeatHit } from "@/lib/search/types";
import { focusPlan, matchesName, readyToFocus, seatRows } from "./find-colleague";

const hit = (id: string, code: string, roomCode: string, occ: string | null): SeatHit => ({
  id,
  code,
  roomId: `r-${roomCode}`,
  roomCode,
  occupant: occ ? { id: occ, displayName: "Same Name" } : null,
});
const ann = { id: "m1", displayName: "Ann" };

describe("matchesName", () => {
  it("matches diacritics-insensitively", () => {
    expect(matchesName("nguyen", "Nguyễn Văn A")).toBe(true);
    expect(matchesName("NGUYỄN", "nguyen van a")).toBe(true);
    expect(matchesName("do", "Đỗ An")).toBe(true);
    expect(matchesName("xyz", "Nguyễn")).toBe(false);
  });
  it("matches nothing for an empty query", () => {
    expect(matchesName("", "Ann")).toBe(false);
    expect(matchesName("  ", "Ann")).toBe(false);
  });
});

describe("seatRows", () => {
  const hits = [hit("s3", "B2", "A", "m1"), hit("s1", "A1", "B", "m1"), hit("s2", "A9", "A", "m1")];
  it("puts the checked-in seat first, then room code and seat code", () => {
    const rows = seatRows({
      members: [ann],
      seatHits: hits,
      presence: [{ memberId: "m1", seatId: "s1" }],
    });
    expect(rows.map((r) => r.seat?.id)).toEqual(["s1", "s2", "s3"]);
    expect(rows.map((r) => r.checkedIn)).toEqual([true, false, false]);
  });
  it("gives one No seat row for a member without a seat", () => {
    const rows = seatRows({ members: [ann], seatHits: [], presence: [] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ seat: null, checkedIn: false });
  });
  it("ignores seats of another occupant with the same name", () => {
    const rows = seatRows({
      members: [ann],
      seatHits: [hit("x", "Z1", "A", "m2")],
      presence: [],
    });
    expect(rows[0].seat).toBeNull();
  });
  it("is checked in only when the presence lists the member at that seat", () => {
    const rows = seatRows({
      members: [ann],
      seatHits: [hit("s1", "A1", "A", "m1")],
      presence: [{ memberId: "m2", seatId: "s1" }],
    });
    expect(rows[0].checkedIn).toBe(false);
  });
});

describe("focusPlan", () => {
  const target = { roomCode: "A", seatCode: "A1" };
  it("focuses now in the shown room", () => {
    expect(focusPlan({ shownRoomCode: "A", placedCodes: new Set(["A1"]), target })).toEqual({
      navigateTo: null,
      focusNow: true,
    });
  });
  it("navigates to another room and waits", () => {
    expect(focusPlan({ shownRoomCode: "B", placedCodes: new Set(["A1"]), target })).toEqual({
      navigateTo: "A",
      focusNow: false,
    });
  });
  it("does not focus a seat missing from the map", () => {
    expect(focusPlan({ shownRoomCode: "A", placedCodes: new Set(), target })).toEqual({
      navigateTo: null,
      focusNow: false,
    });
  });
});

describe("readyToFocus", () => {
  const pending = { roomCode: "A", seatCode: "A1" };
  it("waits for the target room's map", () => {
    expect(readyToFocus({ pending, shownRoomCode: "B", placedCodes: new Set(["A1"]) })).toBe(false);
    expect(readyToFocus({ pending, shownRoomCode: "A", placedCodes: new Set(["Q"]) })).toBe(false);
    expect(readyToFocus({ pending: null, shownRoomCode: "A", placedCodes: new Set(["A1"]) })).toBe(
      false,
    );
    expect(readyToFocus({ pending, shownRoomCode: "A", placedCodes: new Set(["A1"]) })).toBe(true);
  });
});
