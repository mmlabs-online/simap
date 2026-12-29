import { describe, expect, it } from "vitest";
import type { SeatHit } from "@/lib/search/types";
import {
  focusPlan,
  matchesName,
  readsOutcome,
  readyToFocus,
  seatRows,
  type FindTarget,
  type FoundLobby,
} from "./find-colleague";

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
      presence: [{ memberId: "m1", seatId: "s1", roomId: "r-B" }],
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
      presence: [{ memberId: "m2", seatId: "s1", roomId: "r-A" }],
    });
    expect(rows[0].checkedIn).toBe(false);
  });
});

describe("seatRows lobby (PRE-16)", () => {
  const lobby: FoundLobby = { roomId: "r-L", roomCode: "L", name: "Sảnh Tầng 2" };
  const bao = { id: "m2", displayName: "Bảo Nguyễn" };
  const inLobby = (memberId: string) => ({ memberId, seatId: null, roomId: "r-L" });
  it("a member checked in to a lobby: a first lobby row, checked in; their seats follow as not in today", () => {
    const rows = seatRows({
      members: [bao],
      seatHits: [hit("s1", "A1", "A", "m2")],
      presence: [inLobby("m2")],
      lobbies: [lobby],
    });
    expect(rows.map((r) => [r.lobby?.name ?? null, r.seat?.id ?? null, r.checkedIn])).toEqual([
      ["Sảnh Tầng 2", null, true],
      [null, "s1", false],
    ]);
  });
  it("a seatless member in a lobby has no 'No seat' row", () => {
    const rows = seatRows({
      members: [bao],
      seatHits: [],
      presence: [inLobby("m2")],
      lobbies: [lobby],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ seat: null, lobby, checkedIn: true });
  });
  it("a seatless member not checked in: No seat", () => {
    const rows = seatRows({
      members: [bao],
      seatHits: [],
      presence: [inLobby("m9")],
      lobbies: [lobby],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ seat: null, lobby: null, checkedIn: false });
  });
  it("a seatless presence row in a room that is not an open lobby gives no lobby row", () => {
    const rows = seatRows({
      members: [bao],
      seatHits: [],
      presence: [{ memberId: "m2", seatId: null, roomId: "r-X" }],
      lobbies: [lobby],
    });
    expect(rows[0].lobby).toBeNull();
  });
});

describe("focusPlan", () => {
  const target: FindTarget = { kind: "seat", roomCode: "A", seatCode: "A1" };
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
  const pending: FindTarget = { kind: "seat", roomCode: "A", seatCode: "A1" };
  it("waits for the target room's map", () => {
    expect(readyToFocus({ pending, shownRoomCode: "B", placedCodes: new Set(["A1"]) })).toBe(false);
    expect(readyToFocus({ pending, shownRoomCode: "A", placedCodes: new Set(["Q"]) })).toBe(false);
    expect(readyToFocus({ pending: null, shownRoomCode: "A", placedCodes: new Set(["A1"]) })).toBe(
      false,
    );
    expect(readyToFocus({ pending, shownRoomCode: "A", placedCodes: new Set(["A1"]) })).toBe(true);
  });
});

describe("lobby targets", () => {
  const target: FindTarget = { kind: "lobby", roomCode: "L", name: "Sảnh", memberId: "m1" };
  it("focusPlan: announce now in the shown lobby, else navigate", () => {
    expect(focusPlan({ shownRoomCode: "L", placedCodes: new Set(), target })).toEqual({
      navigateTo: null,
      focusNow: true,
    });
    expect(focusPlan({ shownRoomCode: "A", placedCodes: new Set(), target })).toEqual({
      navigateTo: "L",
      focusNow: false,
    });
  });
  it("readyToFocus: ready once the lobby is shown", () => {
    expect(readyToFocus({ pending: target, shownRoomCode: "A", placedCodes: new Set() })).toBe(
      false,
    );
    expect(readyToFocus({ pending: target, shownRoomCode: "L", placedCodes: new Set() })).toBe(
      true,
    );
  });
});

describe("lobby target memberId", () => {
  it("FC1 a lobby target carries memberId; focusPlan is unchanged", () => {
    const target: FindTarget = { kind: "lobby", roomCode: "L", name: "Sảnh", memberId: "m7" };
    expect(target.memberId).toBe("m7");
    expect(focusPlan({ shownRoomCode: "L", placedCodes: new Set(), target })).toEqual({
      navigateTo: null,
      focusNow: true,
    });
  });
});

describe("failed reads (BUG-041)", () => {
  const ok = { ok: true } as const;
  const no = (code: string) => ({ ok: false, code }) as const;
  const lobby: FoundLobby = { roomId: "r-L", roomCode: "L", name: "Sảnh" };
  const bao = { id: "m2", displayName: "Bảo" };
  const failed = (roomIds: string[] = [], seatMemberIds: string[] = []) => ({
    roomIds: new Set(roomIds),
    seatMemberIds: new Set(seatMemberIds),
  });

  it("L1 readsOutcome: error when all failed or on an access code, partial when some failed", () => {
    expect(readsOutcome([])).toBe("complete");
    expect(readsOutcome([ok, ok])).toBe("complete");
    expect(readsOutcome([ok, no("unavailable")])).toBe("partial");
    expect(readsOutcome([no("unavailable"), no("internal")])).toBe("error");
    for (const code of [
      "unauthenticated",
      "org_required",
      "forbidden",
      "member_deactivated",
      "org_maintenance",
    ]) {
      expect(readsOutcome([ok, no(code)])).toBe("error");
    }
  });

  it("L2 a failed seat room gives an unknown check-in, never 'not in'", () => {
    const rows = seatRows({
      members: [ann],
      seatHits: [hit("s1", "A1", "A", "m1")],
      presence: [],
      failed: failed(["r-A"]),
    });
    expect(rows.map((r) => r.checkedIn)).toEqual([null]);
  });

  it("L3 a failed lobby: unknown for a member found nowhere, a found member keeps true and false", () => {
    const rows = seatRows({
      members: [ann, bao],
      seatHits: [hit("s1", "A1", "A", "m1"), hit("s2", "A2", "A", "m1")],
      presence: [{ memberId: "m1", seatId: "s1", roomId: "r-A" }],
      lobbies: [lobby],
      failed: failed(["r-L"]),
    });
    expect(rows.map((r) => [r.member.id, r.seat?.id ?? null, r.checkedIn])).toEqual([
      ["m1", "s1", true],
      ["m1", "s2", false],
      ["m2", null, null],
    ]);
  });

  it("L4 a failed seat search gives no 'No seat' row; a lobby presence still gives the lobby row", () => {
    const input = { members: [bao], seatHits: [], lobbies: [lobby], failed: failed([], ["m2"]) };
    expect(seatRows({ ...input, presence: [] })).toEqual([]);
    const rows = seatRows({
      ...input,
      presence: [{ memberId: "m2", seatId: null, roomId: "r-L" }],
    });
    expect(rows.map((r) => [r.lobby?.roomCode, r.seat, r.checkedIn])).toEqual([["L", null, true]]);
  });

  it("L5 the checked-in seat still sorts first", () => {
    const rows = seatRows({
      members: [bao, ann],
      seatHits: [
        hit("s3", "B2", "A", "m1"),
        hit("s1", "A1", "B", "m1"),
        hit("s2", "C1", "C", "m2"),
      ],
      presence: [{ memberId: "m1", seatId: "s1", roomId: "r-B" }],
      failed: failed(["r-C"]),
    });
    expect(rows.map((r) => [r.seat?.id, r.checkedIn])).toEqual([
      ["s2", null],
      ["s1", true],
      ["s3", false],
    ]);
  });
});
