import { describe, expect, it } from "vitest";
import {
  checkinViewChoice,
  chooseHref,
  pendingRequestLines,
  requestCardDefault,
  requestCardOpen,
  requestCardRooms,
} from "./request-card";

const room = (code: string, disabled = false) => ({ code, name: `Room ${code}`, disabled });

describe("requestCardRooms", () => {
  it("drops disabled rooms and sorts by code", () => {
    expect(requestCardRooms([room("B2"), room("A1", true), room("A0")]).map((r) => r.code)).toEqual(
      ["A0", "B2"],
    );
  });
  it("empty and all-disabled lists give empty", () => {
    expect(requestCardRooms([])).toEqual([]);
    expect(requestCardRooms([room("A", true)])).toEqual([]);
  });
});

describe("requestCardDefault", () => {
  const rooms = [{ code: "A1" }, { code: "B2" }];
  it("an offered ?room= wins", () => {
    expect(requestCardDefault(rooms, "B2")).toBe("B2");
  });
  it("a missing, unknown or disabled (not offered) ?room= falls to the first by code", () => {
    expect(requestCardDefault(rooms, null)).toBe("A1");
    expect(requestCardDefault(rooms, "ZZ")).toBe("A1");
  });
  it("is case-sensitive", () => {
    expect(requestCardDefault(rooms, "b2")).toBe("A1");
  });
  it("RC1-RC3: ?room= wins, else the first lobby by code, else the first room", () => {
    const withLobby = [{ code: "A1" }, { code: "L2", lobby: true }, { code: "L1", lobby: true }];
    expect(requestCardDefault(withLobby, "A1")).toBe("A1");
    expect(requestCardDefault(withLobby, null)).toBe("L1");
    expect(requestCardDefault(rooms, null)).toBe("A1");
  });
  it("no rooms gives null", () => {
    expect(requestCardDefault([], "A1")).toBeNull();
  });
});

describe("pendingRequestLines", () => {
  const item = (id: string, status: string, roomCode: string) => ({
    id,
    status,
    seat: { code: "B2-03", roomCode },
  });
  it("keeps only pending, with the seat code and room name", () => {
    expect(
      pendingRequestLines(
        [item("1", "pending", "B2"), item("2", "approved", "B2"), item("3", "cancelled", "B2")],
        [{ code: "B2", name: "Phòng Họp Lớn" }],
      ),
    ).toEqual([{ id: "1", seatCode: "B2-03", roomName: "Phòng Họp Lớn" }]);
  });
  it("a room not in the list falls back to its code", () => {
    expect(pendingRequestLines([item("1", "pending", "X9")], [])[0].roomName).toBe("X9");
  });
});

describe("requestCardOpen", () => {
  const base = {
    seats: "ready",
    seatCount: 0,
    rooms: "ready",
    presence: "ready",
    today: false,
    browsing: false,
    shownIsRoom: false,
  } as const;
  it("is false until seats and rooms are ready", () => {
    expect(requestCardOpen({ ...base, seats: "loading" })).toBe(false);
    expect(requestCardOpen({ ...base, seats: "error" })).toBe(false);
    expect(requestCardOpen({ ...base, rooms: "loading" })).toBe(false);
  });
  it("RC4: presence loading closes it", () => {
    expect(requestCardOpen({ ...base, presence: "loading" })).toBe(false);
  });
  it("RC5: checked in today (a lobby check-in) closes it", () => {
    expect(requestCardOpen({ ...base, today: true })).toBe(false);
  });
  it("RC6: not today, a presence error leaves it open as before", () => {
    expect(requestCardOpen({ ...base, presence: "error" })).toBe(true);
  });
  it("is false for a member with seats", () => {
    expect(requestCardOpen({ ...base, seatCount: 1 })).toBe(false);
  });
  it("is true with no seat and not browsing, also when a room is shown", () => {
    expect(requestCardOpen(base)).toBe(true);
    expect(requestCardOpen({ ...base, shownIsRoom: true })).toBe(true);
  });
  it("browsing with a shown room closes it; a room that is gone reopens it", () => {
    expect(requestCardOpen({ ...base, browsing: true, shownIsRoom: true })).toBe(false);
    expect(requestCardOpen({ ...base, browsing: true, shownIsRoom: false })).toBe(true);
  });
});

describe("chooseHref", () => {
  it("the linked room keeps ?seat=", () => {
    expect(chooseHref("/checkin", "B2", "B2", "B2-03")).toBe("/checkin?room=B2&seat=B2-03");
  });
  it("another room, or no ?room=, drops it", () => {
    expect(chooseHref("/checkin", "A1", "B2", "B2-03")).toBe("/checkin?room=A1");
    expect(chooseHref("/checkin", "A1", null, "B2-03")).toBe("/checkin?room=A1");
  });
  it("no seat in the link", () => {
    expect(chooseHref("/checkin", "B2", "B2", null)).toBe("/checkin?room=B2");
  });
});

describe("checkinViewChoice", () => {
  it("shows an error with retry for a member with no seat when the rooms list failed", () => {
    expect(checkinViewChoice({ seats: "ready", rooms: "error", shownKind: "noSeat" })).toBe(
      "roomsError",
    );
    expect(checkinViewChoice({ seats: "ready", rooms: "error", shownKind: "loading" })).toBe(
      "roomsError",
    );
  });
  it("keeps the map of a member with a seat when only the rooms list failed", () => {
    expect(checkinViewChoice({ seats: "ready", rooms: "error", shownKind: "room" })).toBe("room");
  });
  it("shows the seats error first", () => {
    expect(checkinViewChoice({ seats: "error", rooms: "error", shownKind: "noSeat" })).toBe(
      "seatsError",
    );
  });
  it("loads while rooms or the shown room are not known", () => {
    expect(checkinViewChoice({ seats: "ready", rooms: "loading", shownKind: "loading" })).toBe(
      "loading",
    );
    expect(checkinViewChoice({ seats: "ready", rooms: "ready", shownKind: "noSeat" })).toBe(
      "loading",
    );
  });
});
