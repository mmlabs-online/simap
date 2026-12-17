import { describe, expect, it } from "vitest";
import { firstRoom } from "./checkin-room";
import {
  autoOpen,
  buttonAction,
  checkedInToday,
  checkInOutcome,
  firstRoomInputs,
  hasViewLink,
  initialSelection,
  moveRoomOutcome,
  popupReducer,
  popupRooms,
  welcomeRooms,
} from "./checkin-popup";
import type { MyPresenceDto } from "./presence/types";

const active = (source: "self" | "provider" = "self"): MyPresenceDto => ({
  roomId: "r1",
  roomCode: "A1",
  seatId: "s1",
  seatCode: "A1-01",
  checkedInAt: "2026-03-06T01:00:00Z",
  source,
  status: null,
});
const base = {
  seats: "ready",
  seatCount: 1,
  presence: "ready",
  active: null,
  today: false,
} as const;

describe("autoOpen", () => {
  it("false while my seats or my presence is loading (no flash for checked-in members)", () => {
    expect(autoOpen({ ...base, seats: "loading" })).toBe(false);
    expect(autoOpen({ ...base, presence: "loading" })).toBe(false);
  });
  it("false when presence is set, for source self and provider (checked in from any source)", () => {
    expect(autoOpen({ ...base, active: active("self") })).toBe(false);
    expect(autoOpen({ ...base, active: active("provider") })).toBe(false);
  });
  it("false on a presence or seats error; false with zero seats", () => {
    expect(autoOpen({ ...base, presence: "error" })).toBe(false);
    expect(autoOpen({ ...base, seats: "error" })).toBe(false);
    expect(autoOpen({ ...base, seatCount: 0 })).toBe(false);
  });
  it("true with >=1 seat, presence loaded and null (also on a room/seat link)", () => {
    expect(autoOpen(base)).toBe(true);
  });
  it("false when the member already checked in today and checked out (no card after a check-out)", () => {
    expect(autoOpen({ ...base, today: true })).toBe(false);
  });
});

describe("checkedInToday", () => {
  const res = (recent: string[], presence: MyPresenceDto | null = null) => ({
    workDate: "2026-03-06",
    presence,
    recent: recent.map((at, i) => ({ roomId: `r${i}`, roomCode: `A${i}`, lastCheckedInAt: at })),
  });
  it("false without data, with no check-in, or only earlier days", () => {
    expect(checkedInToday(null)).toBe(false);
    expect(checkedInToday(res([]))).toBe(false);
    expect(checkedInToday(res(["2026-03-05T10:00:00Z"]))).toBe(false);
  });
  it("true with an active check-in", () => {
    expect(checkedInToday(res([], active()))).toBe(true);
  });
  it("true for a check-out today, judged by the UTC+7 date", () => {
    // 2026-03-05T17:30Z is 00:30 on 2026-03-06 in UTC+7.
    expect(checkedInToday(res(["2026-03-05T17:30:00Z"]))).toBe(true);
    // 16:59Z is still 23:59 on 2026-03-05 in UTC+7.
    expect(checkedInToday(res(["2026-03-05T16:59:00Z"]))).toBe(false);
  });
  it("ignores an unreadable time", () => {
    expect(checkedInToday(res(["nope"]))).toBe(false);
  });
});

describe("popupReducer", () => {
  it("pending + auto -> open; pending + skip -> closed; open + justLook -> closed; open + checkedIn -> closed", () => {
    expect(popupReducer("pending", "auto")).toBe("open");
    expect(popupReducer("pending", "skip")).toBe("closed");
    expect(popupReducer("open", "justLook")).toBe("closed");
    expect(popupReducer("open", "checkedIn")).toBe("closed");
  });
  it("closed + auto stays closed (once per page load); open + auto is a no-op", () => {
    expect(popupReducer("closed", "auto")).toBe("closed");
    expect(popupReducer("closed", "skip")).toBe("closed");
    expect(popupReducer("open", "auto")).toBe("open");
    expect(popupReducer("open", "skip")).toBe("open");
  });
});

const rooms = [
  { id: "r1", code: "A1", name: "Lab" },
  { id: "r2", code: "B2", name: "Phòng Họp Đà Nẵng" },
  { id: "r3", code: "C3", name: "Annex" },
  { id: "r4", code: "D4", name: "Depot" },
];
const seat = (roomId: string, roomCode: string, code: string, seq: number) => ({
  roomId,
  roomCode,
  code,
  seq,
});

describe("popupRooms", () => {
  it("seat rooms by most recent check-in desc, then never-visited by room code; first row equals firstRoom() for the same inputs", () => {
    const seats = [
      seat("r1", "A1", "A1-01", 1),
      seat("r2", "B2", "B2-01", 1),
      seat("r3", "C3", "C3-01", 1),
    ];
    const recent = [
      { roomId: "r2", roomCode: "B2", lastCheckedInAt: "2026-03-05T01:00:00Z" },
      { roomId: "r3", roomCode: "C3", lastCheckedInAt: "2026-03-06T01:00:00Z" },
      { roomId: "r1", roomCode: "A1", lastCheckedInAt: "garbage" },
    ];
    const { seatRooms } = popupRooms({ rooms, seats, recent, counts: {} });
    expect(seatRooms.map((r) => r.code)).toEqual(["C3", "B2", "A1"]);
    const first = firstRoom({
      activeCheckinRoom: null,
      recentCheckins: recent.map((r) => ({ roomCode: r.roomCode, at: r.lastCheckedInAt })),
      seatRoomCodes: seats.map((s) => s.roomCode),
      defaultLobbyCode: null,
    });
    expect(first).toEqual({ kind: "room", code: seatRooms[0].code });
    const never = popupRooms({ rooms, seats, recent: [], counts: {} }).seatRooms;
    expect(never.map((r) => r.code)).toEqual(["A1", "B2", "C3"]);
  });
  it("several seats in one room -> lowest seq seat code (D77), one row per room", () => {
    const seats = [
      seat("r1", "A1", "A1-09", 9),
      seat("r1", "A1", "A1-02", 2),
      seat("r1", "A1", "A1-05", 5),
    ];
    const { seatRooms } = popupRooms({ rooms, seats, recent: [], counts: {} });
    expect(seatRooms).toHaveLength(1);
    expect(seatRooms[0].seatCode).toBe("A1-02");
  });
  it("count from the map, missing/failed -> null; lastCheckedInAt from recent or null (never)", () => {
    const seats = [seat("r1", "A1", "A1-01", 1), seat("r2", "B2", "B2-01", 1)];
    const { seatRooms } = popupRooms({
      rooms,
      seats,
      recent: [{ roomId: "r1", lastCheckedInAt: "2026-03-06T08:30:00Z" }],
      counts: { r1: 3, r2: null },
    });
    expect(seatRooms[0]).toMatchObject({
      code: "A1",
      count: 3,
      lastCheckedInAt: "2026-03-06T08:30:00Z",
    });
    expect(seatRooms[1]).toMatchObject({ code: "B2", count: null, lastCheckedInAt: null });
    expect(popupRooms({ rooms, seats, recent: [], counts: {} }).seatRooms[0].count).toBeNull();
  });
  it("locked = listed rooms without a seat, sorted by code, never contain a seat room; recent entries of locked rooms are ignored", () => {
    const seats = [seat("r2", "B2", "B2-01", 1)];
    const { seatRooms, locked } = popupRooms({
      rooms: [...rooms].reverse(),
      seats,
      recent: [{ roomId: "r4", lastCheckedInAt: "2026-03-06T08:30:00Z" }],
      counts: {},
    });
    expect(locked.map((r) => r.code)).toEqual(["A1", "C3", "D4"]);
    expect(seatRooms.map((r) => r.code)).toEqual(["B2"]);
  });
  it("rooms list not loaded -> seat rooms still listed (name falls back to empty), locked empty; Vietnamese names kept verbatim", () => {
    const seats = [seat("r2", "B2", "B2-01", 1)];
    const none = popupRooms({ rooms: [], seats, recent: [], counts: {} });
    expect(none.seatRooms[0].name).toBe("");
    expect(none.locked).toEqual([]);
    expect(popupRooms({ rooms, seats, recent: [], counts: {} }).seatRooms[0].name).toBe(
      "Phòng Họp Đà Nẵng",
    );
  });
});

describe("initialSelection", () => {
  const rows = [{ code: "C3" }, { code: "A1" }];
  it("shown room when it is a seat room; else first seat row; no rows -> null", () => {
    expect(initialSelection(rows, "A1")).toBe("A1");
    expect(initialSelection(rows, "Z9")).toBe("C3");
    expect(initialSelection(rows, null)).toBe("C3");
    expect(initialSelection([], "A1")).toBeNull();
  });
});

describe("buttonAction", () => {
  const seatRooms = [
    { roomId: "r1", code: "A1", name: "Phòng A" },
    { roomId: "r2", code: "B2", name: "Phòng B" },
  ];
  const lobbies = [
    { roomId: "l1", code: "L1", name: "Sảnh chính" },
    { roomId: "l2", code: "L2", name: "Sảnh phụ" },
  ];
  const input = { presence: "ready", active: null, seatRooms, lobbies, shownCode: "A1" } as const;
  const inLobby = (roomCode = "L1"): MyPresenceDto => ({
    ...active(),
    roomId: "l1",
    roomCode,
    seatId: null,
    seatCode: null,
  });
  it("BA1: presence loading is hidden", () => {
    expect(buttonAction({ ...input, presence: "loading" })).toEqual({ kind: "hidden" });
  });
  it("BA2: an error in a seat room or a lobby retries; elsewhere it is hidden", () => {
    expect(buttonAction({ ...input, presence: "error" })).toEqual({ kind: "retry" });
    expect(buttonAction({ ...input, presence: "error", shownCode: "L1" })).toEqual({
      kind: "retry",
    });
    expect(buttonAction({ ...input, presence: "error", shownCode: "X9" })).toEqual({
      kind: "hidden",
    });
  });
  it("BA3: not checked in, seat room gives checkin", () => {
    expect(buttonAction(input)).toEqual({ kind: "checkin", roomId: "r1" });
  });
  it("BA4: not checked in, lobby, seatless member gives checkin", () => {
    expect(buttonAction({ ...input, seatRooms: [], shownCode: "L1" })).toEqual({
      kind: "checkin",
      roomId: "l1",
    });
  });
  it("BA5: not checked in, room without own seat is hidden", () => {
    expect(buttonAction({ ...input, shownCode: "X9" })).toEqual({ kind: "hidden" });
    expect(buttonAction({ ...input, shownCode: null })).toEqual({ kind: "hidden" });
    expect(buttonAction({ ...input, seatRooms: [] })).toEqual({ kind: "hidden" });
  });
  it("BA6: active in the shown room gives checkout", () => {
    expect(buttonAction({ ...input, active: active() })).toEqual({ kind: "checkout" });
    expect(buttonAction({ ...input, active: inLobby(), shownCode: "L1" })).toEqual({
      kind: "checkout",
    });
  });
  it("BA7: active in a lobby, shown seat room with own seat gives move", () => {
    expect(buttonAction({ ...input, active: inLobby() })).toEqual({
      kind: "move",
      roomId: "r1",
      name: "Phòng A",
    });
  });
  it("BA8: active in a seat room, shown lobby gives move", () => {
    expect(buttonAction({ ...input, active: active(), shownCode: "L1" })).toEqual({
      kind: "move",
      roomId: "l1",
      name: "Sảnh chính",
    });
  });
  it("BA9: active in a lobby, shown other lobby gives move", () => {
    expect(buttonAction({ ...input, active: inLobby(), shownCode: "L2" })).toEqual({
      kind: "move",
      roomId: "l2",
      name: "Sảnh phụ",
    });
  });
  it("BA10: seat room to seat room stays checkout; a lobby member in a room without own seat checks out", () => {
    expect(buttonAction({ ...input, active: active(), shownCode: "B2" })).toEqual({
      kind: "checkout",
    });
    expect(buttonAction({ ...input, active: inLobby(), shownCode: "X9" })).toEqual({
      kind: "checkout",
    });
  });
});

describe("welcomeRooms", () => {
  const seatRoom = {
    roomId: "r1",
    code: "B2",
    name: "Phòng B",
    seatCode: "B2-01",
    count: null,
    lastCheckedInAt: null,
  };
  const lobbies = [
    { roomId: "l2", code: "L2", name: "Sảnh phụ" },
    { roomId: "l1", code: "L1", name: "Sảnh chính" },
  ];
  it("WR1: seat rooms first, then lobbies by code", () => {
    expect(welcomeRooms([seatRoom], lobbies).map((r) => r.code)).toEqual(["B2", "L1", "L2"]);
  });
  it("WR2: a lobby row has seatCode null", () => {
    expect(welcomeRooms([seatRoom], lobbies)[1]).toEqual({
      roomId: "l1",
      code: "L1",
      name: "Sảnh chính",
      seatCode: null,
    });
  });
  it("WR3: no lobbies gives the seat rooms only", () => {
    expect(welcomeRooms([seatRoom], [])).toEqual([
      { roomId: "r1", code: "B2", name: "Phòng B", seatCode: "B2-01" },
    ]);
  });
});

describe("moveRoomOutcome", () => {
  it("MO1: ok applies, no error", () => {
    expect(moveRoomOutcome({ ok: true })).toEqual({
      apply: true,
      refreshPresence: false,
      reloadSeats: false,
      errorCode: null,
    });
  });
  it("MO2: not_checked_in refreshes presence and shows the error", () => {
    expect(moveRoomOutcome({ ok: false, code: "not_checked_in" })).toEqual({
      apply: false,
      refreshPresence: true,
      reloadSeats: false,
      errorCode: "not_checked_in",
    });
  });
  it("MO3: already_checked_in refreshes, no error", () => {
    expect(moveRoomOutcome({ ok: false, code: "already_checked_in" })).toEqual({
      apply: false,
      refreshPresence: true,
      reloadSeats: false,
      errorCode: null,
    });
  });
  it("MO4: no_seat_in_room reloads seats; lobby_no_space and room_disabled only show the error", () => {
    expect(moveRoomOutcome({ ok: false, code: "no_seat_in_room" })).toMatchObject({
      reloadSeats: true,
      errorCode: "no_seat_in_room",
    });
    for (const code of ["lobby_no_space", "room_disabled"]) {
      expect(moveRoomOutcome({ ok: false, code })).toEqual({
        apply: false,
        refreshPresence: false,
        reloadSeats: false,
        errorCode: code,
      });
    }
  });
});

describe("checkInOutcome", () => {
  it("ok -> close; 409 already_checked_in -> close + refreshPresence; 422 no_seat_in_room -> stay + reloadSeats + error code; other -> stay + error code", () => {
    expect(checkInOutcome({ ok: true })).toEqual({
      close: true,
      refreshPresence: false,
      reloadSeats: false,
      errorCode: null,
    });
    expect(checkInOutcome({ ok: false, code: "already_checked_in" })).toEqual({
      close: true,
      refreshPresence: true,
      reloadSeats: false,
      errorCode: null,
    });
    expect(checkInOutcome({ ok: false, code: "no_seat_in_room" })).toEqual({
      close: false,
      refreshPresence: false,
      reloadSeats: true,
      errorCode: "no_seat_in_room",
    });
    expect(checkInOutcome({ ok: false, code: "unavailable" })).toEqual({
      close: false,
      refreshPresence: false,
      reloadSeats: false,
      errorCode: "unavailable",
    });
  });
});

describe("firstRoomInputs", () => {
  it("null data -> no active room and no recent; maps presence.roomCode and recent -> {roomCode, at}", () => {
    expect(firstRoomInputs(null)).toEqual({ activeCheckinRoom: null, recentCheckins: [] });
    expect(
      firstRoomInputs({
        workDate: "2026-03-06",
        presence: active(),
        recent: [{ roomId: "r2", roomCode: "B2", lastCheckedInAt: "2026-03-05T01:00:00Z" }],
      }),
    ).toEqual({
      activeCheckinRoom: "A1",
      recentCheckins: [{ roomCode: "B2", at: "2026-03-05T01:00:00Z" }],
    });
  });
});

describe("hasViewLink", () => {
  it("true when ?room= names the shown room", () => {
    expect(hasViewLink({ requested: "B2", shownCode: "B2", openCode: null })).toBe(true);
  });
  it("false without a link, or when an unknown ?room= fell back to another room", () => {
    expect(hasViewLink({ requested: null, shownCode: "A1", openCode: null })).toBe(false);
    expect(hasViewLink({ requested: "Q", shownCode: "A1", openCode: null })).toBe(false);
    expect(hasViewLink({ requested: null, shownCode: null, openCode: null })).toBe(false);
  });
  it("true for a ?seat= code, whatever room shows", () => {
    expect(hasViewLink({ requested: null, shownCode: "A1", openCode: "B2-03" })).toBe(true);
    expect(hasViewLink({ requested: null, shownCode: null, openCode: "B2-03" })).toBe(true);
  });
});

describe("welcome -> linked room flow", () => {
  it("the card opens for a seat link, closes on check-in, and the link is kept throughout", () => {
    const link = { requested: "B2", shownCode: "B2", openCode: "B2-03" };
    expect(hasViewLink(link)).toBe(true);
    expect(autoOpen(base)).toBe(true);
    const open = popupReducer("pending", "auto");
    expect(open).toBe("open");
    expect(popupReducer(open, "checkedIn")).toBe("closed");
    expect(hasViewLink(link)).toBe(true);
  });
});
