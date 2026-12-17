import { describe, expect, it } from "vitest";
import {
  decideCheckIn,
  decideCheckOut,
  decideLobbyCheckIn,
  decideMove,
  decideMoveRoom,
  decideProviderCheckIn,
  decideProviderTarget,
  isActive,
} from "./rules";

const A = { roomId: "r1", seatId: "s1" };

describe("decideCheckIn", () => {
  const base = { roomId: "r1", todayRowExists: false, lowestSeatId: "s1" as string | null };
  it("active in the same room is the same record", () => {
    expect(decideCheckIn({ ...base, active: A })).toBe("same");
  });
  it("active in another room is refused, even when the target room has no seat", () => {
    expect(decideCheckIn({ ...base, roomId: "r2", lowestSeatId: null, active: A })).toBe(
      "refuse_other_room",
    );
  });
  it("no active and no seat is refused", () => {
    expect(decideCheckIn({ ...base, active: null, lowestSeatId: null })).toBe("refuse_no_seat");
  });
  it("a closed or stale row today is reopened", () => {
    expect(decideCheckIn({ ...base, active: null, todayRowExists: true })).toBe("reopen");
  });
  it("no row inserts", () => {
    expect(decideCheckIn({ ...base, active: null })).toBe("insert");
  });
});

describe("decideMove", () => {
  const mine = { id: "s2", roomId: "r1", occupantId: "m1" };
  const i = { active: A, memberId: "m1", target: mine };
  it("no active check-in wins over a bad target", () => {
    expect(decideMove({ ...i, active: null, target: null })).toBe("refuse_not_checked_in");
  });
  it("unknown, not mine and other room are refused", () => {
    expect(decideMove({ ...i, target: null })).toBe("refuse_not_yours");
    expect(decideMove({ ...i, target: { ...mine, occupantId: "m2" } })).toBe("refuse_not_yours");
    expect(decideMove({ ...i, target: { ...mine, roomId: "r2" } })).toBe("refuse_not_yours");
  });
  it("the seat already used is a no-op", () => {
    expect(decideMove({ ...i, target: { ...mine, id: "s1" } })).toBe("noop");
  });
  it("another own seat moves", () => {
    expect(decideMove(i)).toBe("move");
  });
});

describe("decideCheckOut", () => {
  it("none is a no-op, active checks out", () => {
    expect(decideCheckOut({ active: null })).toBe("noop");
    expect(decideCheckOut({ active: A })).toBe("check_out");
  });
});

describe("isActive", () => {
  const ok = {
    workDate: "2026-11-26",
    today: "2026-11-26",
    checkedOut: false,
    seatId: "s1" as string | null,
    roomLobby: false,
    seatOccupantId: "m1" as string | null,
    memberId: "m1",
  };
  it("today, open and held is active", () => {
    expect(isActive(ok)).toBe(true);
  });
  it("an earlier work date, a checked-out row or a lost seat is ended", () => {
    expect(isActive({ ...ok, workDate: "2026-11-25" })).toBe(false);
    expect(isActive({ ...ok, checkedOut: true })).toBe(false);
    expect(isActive({ ...ok, seatOccupantId: "m2" })).toBe(false);
    expect(isActive({ ...ok, seatOccupantId: null })).toBe(false);
  });
  const lobby = { ...ok, seatId: null, roomLobby: true, seatOccupantId: null };
  it("isActive: seatless row in a lobby is active today and open; ended when checked out or an earlier work date", () => {
    expect(isActive(lobby)).toBe(true);
    expect(isActive({ ...lobby, checkedOut: true })).toBe(false);
    expect(isActive({ ...lobby, workDate: "2026-11-25" })).toBe(false);
  });
  it("isActive: seatless row outside a lobby is never active", () => {
    expect(isActive({ ...lobby, roomLobby: false })).toBe(false);
  });
  it("isActive: a seated row in a lobby room still needs its seat held", () => {
    expect(isActive({ ...ok, roomLobby: true, seatOccupantId: "m2" })).toBe(false);
  });
});

describe("decideProviderCheckIn", () => {
  const base = { active: null, todayRowExists: false, hasTarget: true };
  it("active in the same room -> skip_active", () => {
    expect(decideProviderCheckIn({ ...base, active: A })).toBe("skip_active");
  });
  it("active in another room -> skip_active (never a refusal)", () => {
    expect(decideProviderCheckIn({ ...base, active: { roomId: "r2", seatId: "s9" } })).toBe(
      "skip_active",
    );
  });
  it("no active, row for today (checked out) -> skip_today_row", () => {
    expect(decideProviderCheckIn({ ...base, todayRowExists: true })).toBe("skip_today_row");
  });
  it("no row today, no seat in the room -> skip_no_seat", () => {
    expect(decideProviderCheckIn({ ...base, hasTarget: false })).toBe("skip_no_seat");
  });
  it("no row today, seat -> insert", () => {
    expect(decideProviderCheckIn(base)).toBe("insert");
  });
});

describe("decideProviderTarget", () => {
  const base = { namedLobby: false, lowestSeatId: null as string | null, seatAnywhere: false };
  it("named lobby wins, even with seats elsewhere", () => {
    expect(decideProviderTarget({ ...base, namedLobby: true, seatAnywhere: true })).toBe(
      "named_lobby",
    );
  });
  it("a seat in the named room", () => {
    expect(decideProviderTarget({ ...base, lowestSeatId: "s1", seatAnywhere: true })).toBe(
      "named_seat",
    );
  });
  it("no seat there but a seat elsewhere -> skip_no_seat", () => {
    expect(decideProviderTarget({ ...base, seatAnywhere: true })).toBe("skip_no_seat");
  });
  it("no seat anywhere -> fallback_lobby", () => {
    expect(decideProviderTarget(base)).toBe("fallback_lobby");
  });
});

describe("decideMoveRoom", () => {
  const seatActive = { roomId: "R1", seatId: "s1" };
  const lobbyActive = { roomId: "L1", seatId: null };
  const seatTarget = { lobby: false, disabled: false };
  const lobbyTarget = { lobby: true, disabled: false };
  it("no active -> refuse_not_checked_in, even with a missing or disabled target", () => {
    const base = { active: null, activeLobby: false, roomId: "X" };
    expect(decideMoveRoom({ ...base, target: null })).toBe("refuse_not_checked_in");
    expect(decideMoveRoom({ ...base, target: { lobby: false, disabled: true } })).toBe(
      "refuse_not_checked_in",
    );
  });
  it("same room -> same, even when the target is disabled", () => {
    expect(
      decideMoveRoom({
        active: lobbyActive,
        activeLobby: true,
        roomId: "L1",
        target: { lobby: true, disabled: true },
      }),
    ).toBe("same");
  });
  it("missing target -> refuse_not_found; disabled -> refuse_disabled before the type check", () => {
    const base = { active: seatActive, activeLobby: false, roomId: "R2" };
    expect(decideMoveRoom({ ...base, target: null })).toBe("refuse_not_found");
    expect(decideMoveRoom({ ...base, target: { lobby: false, disabled: true } })).toBe(
      "refuse_disabled",
    );
  });
  it("seat room -> seat room -> refuse_seat_to_seat", () => {
    expect(
      decideMoveRoom({ active: seatActive, activeLobby: false, roomId: "R2", target: seatTarget }),
    ).toBe("refuse_seat_to_seat");
  });
  it("lobby -> seat room; seat room -> lobby; lobby -> lobby", () => {
    expect(
      decideMoveRoom({ active: lobbyActive, activeLobby: true, roomId: "R2", target: seatTarget }),
    ).toBe("to_seat_room");
    expect(
      decideMoveRoom({ active: seatActive, activeLobby: false, roomId: "L2", target: lobbyTarget }),
    ).toBe("to_lobby");
    expect(
      decideMoveRoom({ active: lobbyActive, activeLobby: true, roomId: "L2", target: lobbyTarget }),
    ).toBe("to_lobby");
  });
});

describe("decideLobbyCheckIn", () => {
  const base = { roomId: "L", todayRowExists: false, canStand: true };
  it("active in the same lobby is same, even when it cannot stand", () => {
    expect(
      decideLobbyCheckIn({ ...base, canStand: false, active: { roomId: "L", seatId: null } }),
    ).toBe("same");
  });
  it("active elsewhere is refuse_other_room", () => {
    expect(decideLobbyCheckIn({ ...base, active: A })).toBe("refuse_other_room");
    expect(decideLobbyCheckIn({ ...base, canStand: false, active: A })).toBe("refuse_other_room");
  });
  it("no active, cannot stand is refuse_no_space", () => {
    expect(decideLobbyCheckIn({ ...base, active: null, canStand: false })).toBe("refuse_no_space");
  });
  it("reopen vs insert by todayRowExists", () => {
    expect(decideLobbyCheckIn({ ...base, active: null, todayRowExists: true })).toBe("reopen");
    expect(decideLobbyCheckIn({ ...base, active: null })).toBe("insert");
  });
});
