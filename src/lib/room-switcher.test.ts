import { describe, expect, it } from "vitest";
import type { RoomDto } from "./rooms/types";
import {
  checkinGoTarget,
  checkinRoomHref,
  filterRooms,
  keepGoodRooms,
  pickerKey,
  roomCodeFromQuery,
  visibleSelection,
} from "./room-switcher";

const room = (code: string): RoomDto => ({
  id: code,
  code,
  name: code,
  description: null,
  floor: null,
  seatCount: 0,
  occupiedCount: 0,
  disabled: false,
  musicLounge: false,
  lobby: false,
});

describe("keepGoodRooms", () => {
  const prev = [room("A")];
  it("takes a ready list, even an empty one", () => {
    expect(keepGoodRooms(prev, "ready", [room("B")])).toEqual([room("B")]);
    expect(keepGoodRooms(prev, "ready", [])).toEqual([]);
  });
  it("keeps the previous list on loading or error", () => {
    expect(keepGoodRooms(prev, "error", [])).toBe(prev);
    expect(keepGoodRooms(prev, "loading", [])).toBe(prev);
  });
});

describe("visibleSelection", () => {
  it("returns a listed code", () => {
    expect(visibleSelection([room("A"), room("B")], "B")).toBe("B");
  });
  it("returns empty for an unlisted code or an empty list", () => {
    expect(visibleSelection([room("A")], "B")).toBe("");
    expect(visibleSelection([], "B")).toBe("");
  });
  it("leaves Go with no target when the code is not listed", () => {
    expect(checkinGoTarget("/checkin", visibleSelection([], "B"), null)).toBeNull();
  });
});

describe("roomCodeFromQuery", () => {
  it("none, empty, multiple, invalid chars, too long → null; valid code", () => {
    expect(roomCodeFromQuery([])).toBeNull();
    expect(roomCodeFromQuery([""])).toBeNull();
    expect(roomCodeFromQuery(["A1", "B2"])).toBeNull();
    expect(roomCodeFromQuery(["a 1"])).toBeNull();
    expect(roomCodeFromQuery(["A".repeat(33)])).toBeNull();
    expect(roomCodeFromQuery(["C302"])).toBe("C302");
    expect(roomCodeFromQuery(["A.1_b-2".toUpperCase()])).toBe("A.1_B-2");
  });
});

describe("checkinRoomHref", () => {
  it("bare path, room only, room + seat, seat only, encodes values", () => {
    expect(checkinRoomHref("/", null, null)).toBe("/");
    expect(checkinRoomHref("/checkin", "A1", null)).toBe("/checkin?room=A1");
    expect(checkinRoomHref("/checkin", "A1", "A1-01")).toBe("/checkin?room=A1&seat=A1-01");
    expect(checkinRoomHref("/", null, "A1-01")).toBe("/?seat=A1-01");
    expect(checkinRoomHref("/", "A&B", null)).toBe("/?room=A%26B");
  });
});

describe("checkinGoTarget", () => {
  it("empty or current selection → null; other code → href with ?room=", () => {
    expect(checkinGoTarget("/", "", "A1")).toBeNull();
    expect(checkinGoTarget("/", "A1", "A1")).toBeNull();
    expect(checkinGoTarget("/checkin", "B2", "A1")).toBe("/checkin?room=B2");
    expect(checkinGoTarget("/", "B2", null)).toBe("/?room=B2");
  });
});

describe("filterRooms", () => {
  const named = (code: string, name: string): RoomDto => ({ ...room(code), name });
  const rooms = [named("C302", "Phòng họp"), named("A1", "Đào tạo"), named("B2", "Lab")];
  it("matches the code, case-insensitive", () => {
    expect(filterRooms(rooms, "c3").map((r) => r.code)).toEqual(["C302"]);
  });
  it("matches the name ignoring diacritics and đ", () => {
    expect(filterRooms(rooms, "phong hop").map((r) => r.code)).toEqual(["C302"]);
    expect(filterRooms(rooms, "dao").map((r) => r.code)).toEqual(["A1"]);
    expect(filterRooms(rooms, "PHÒNG").map((r) => r.code)).toEqual(["C302"]);
  });
  it("an empty or whitespace query returns all in order; no match returns []", () => {
    expect(filterRooms(rooms, "")).toBe(rooms);
    expect(filterRooms(rooms, "  ")).toBe(rooms);
    expect(filterRooms(rooms, "zzz")).toEqual([]);
    expect(filterRooms(rooms, " lab ").map((r) => r.code)).toEqual(["B2"]);
  });
});

describe("pickerKey", () => {
  it("ArrowDown opens and moves, clamps at the last; ArrowUp clamps at 0; Home/End", () => {
    expect(pickerKey("ArrowDown", { open: false, active: -1 }, 3)).toEqual({
      open: true,
      active: 0,
    });
    expect(pickerKey("ArrowDown", { open: true, active: 0 }, 3)).toEqual({ open: true, active: 1 });
    expect(pickerKey("ArrowDown", { open: true, active: 2 }, 3)).toEqual({ open: true, active: 2 });
    expect(pickerKey("ArrowUp", { open: true, active: 0 }, 3)).toEqual({ open: true, active: 0 });
    expect(pickerKey("ArrowUp", { open: true, active: 2 }, 3)).toEqual({ open: true, active: 1 });
    expect(pickerKey("Home", { open: true, active: 2 }, 3)).toEqual({ open: true, active: 0 });
    expect(pickerKey("End", { open: true, active: 0 }, 3)).toEqual({ open: true, active: 2 });
    expect(pickerKey("Home", { open: false, active: -1 }, 3)).toBeNull();
  });
  it("Enter picks the active option only when open and active >= 0; Escape closes and resets; Tab closes; other keys return null", () => {
    expect(pickerKey("Enter", { open: true, active: 1 }, 3)).toEqual({
      open: false,
      active: -1,
      pick: 1,
    });
    expect(pickerKey("Enter", { open: false, active: 1 }, 3)).toBeNull();
    expect(pickerKey("Enter", { open: true, active: -1 }, 3)).toBeNull();
    expect(pickerKey("Escape", { open: true, active: 1 }, 3)).toEqual({
      open: false,
      active: -1,
      reset: true,
    });
    expect(pickerKey("Escape", { open: false, active: -1 }, 3)).toBeNull();
    expect(pickerKey("Tab", { open: true, active: 1 }, 3)).toEqual({ open: false, active: -1 });
    expect(pickerKey("a", { open: true, active: 1 }, 3)).toBeNull();
  });
  it("with count 0: ArrowDown opens with active -1, Enter picks nothing", () => {
    expect(pickerKey("ArrowDown", { open: false, active: -1 }, 0)).toEqual({
      open: true,
      active: -1,
    });
    expect(pickerKey("Enter", { open: true, active: -1 }, 0)).toBeNull();
  });
});
