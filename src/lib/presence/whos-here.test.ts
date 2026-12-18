import { describe, expect, it } from "vitest";
import type { SeatView } from "@/lib/sprites/layout";
import { fromAvatarLook, type CharacterLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { checkinTime, presentCount, whosHereRows } from "./whos-here";
import type { RoomPresenceMember } from "./types";

const member = (p: Partial<RoomPresenceMember> = {}): RoomPresenceMember => ({
  memberId: "m1",
  displayName: "Lee",
  seatId: "s1",
  seatCode: "A1",
  checkedInAt: "2026-03-06T01:30:00Z",
  source: "self",
  status: null,
  ...p,
});
const none = new Set<string>();

describe("whosHereRows status", () => {
  it("row carries the member's status (and null)", () => {
    const rows = whosHereRows({
      members: [member({ status: "need_help" }), member({ memberId: "m2" })],
      seatViews: {},
      placedCodes: none,
      lobbyShown: false,
    });
    expect(rows.map((r) => r.status)).toEqual(["need_help", null]);
  });
});

describe("whosHereRows", () => {
  it("keeps every member the API returns, in API order, including members whose seat is not on the map", () => {
    const rows = whosHereRows({
      members: [member({ memberId: "m2", seatCode: "Z9" }), member({ memberId: "m1" })],
      seatViews: {},
      placedCodes: new Set(["A1"]),
      lobbyShown: false,
    });
    expect(rows.map((r) => [r.memberId, r.focusable])).toEqual([
      ["m2", false],
      ["m1", true],
    ]);
  });

  it("character is the seat view's character when its occupant is the member, else derived from the member id", () => {
    const character: CharacterLook = fromAvatarLook(
      lookFromChoice({ skin: 1, hair: 2, style: 3, shirt: 4 }),
    );
    const derived = (id: string) => fromAvatarLook(lookFromChoice(derivedChoice(id)));
    const seatViews: Record<string, SeatView> = {
      s1: { state: "occupied", avatarSeed: "m1", name: "Lee", look: null, character },
      s2: { state: "occupied", avatarSeed: "other", name: "X", look: null, character },
    };
    const rows = whosHereRows({
      members: [member(), member({ memberId: "m2", seatId: "s2" }), member({ memberId: "m3" })],
      seatViews,
      placedCodes: none,
      lobbyShown: false,
    });
    expect(rows[0].character).toEqual(character);
    expect(rows[1].character).toEqual(derived("m2"));
    expect(rows[2].character).toEqual(derived("m3"));
  });

  it("source is passed through, an empty display name is flagged, Vietnamese names stay verbatim", () => {
    const rows = whosHereRows({
      members: [
        member({ displayName: "Nguyễn Thị Ánh", source: "provider" }),
        member({ memberId: "m2", displayName: "  " }),
      ],
      seatViews: {},
      placedCodes: none,
      lobbyShown: false,
    });
    expect(rows[0]).toMatchObject({ name: "Nguyễn Thị Ánh", source: "provider", unnamed: false });
    expect(rows[1].unnamed).toBe(true);
  });
});

describe("checkinTime", () => {
  it("shows HH:mm in UTC+7", () => {
    expect(checkinTime("2026-03-06T01:30:00Z")).toBe("08:30");
    expect(checkinTime("2026-03-06T17:05:00Z")).toBe("00:05");
  });

  it("returns an invalid input unchanged", () => {
    expect(checkinTime("not a time")).toBe("not a time");
  });
});

describe("whosHereRows lobby (PRE-16)", () => {
  it("a seatless member: seatCode null, lobby true, not focusable; Vietnamese name kept", () => {
    const rows = whosHereRows({
      members: [
        member({ memberId: "m3", displayName: "Nguyễn Thị Ánh", seatId: null, seatCode: null }),
        member(),
      ],
      seatViews: { s1: { state: "occupied", avatarSeed: "m1", name: "Lee", look: null } },
      placedCodes: new Set(["A1"]),
      lobbyShown: false,
    });
    expect(rows[0]).toMatchObject({
      name: "Nguyễn Thị Ánh",
      seatCode: null,
      lobby: true,
      focusable: false,
    });
    expect(rows[1]).toMatchObject({ seatCode: "A1", lobby: false, focusable: true });
  });
});

describe("whosHereRows lobby focus", () => {
  it("WH1 a lobby row is focusable when lobbyShown, not otherwise; seated rows unchanged", () => {
    const lobbyRow = member({ seatId: null, seatCode: null });
    const seatedRow = member({ memberId: "m2" });
    const rows = (lobbyShown: boolean) =>
      whosHereRows({
        members: [lobbyRow, seatedRow],
        seatViews: {},
        placedCodes: none,
        lobbyShown,
      });
    expect(rows(true).map((r) => r.focusable)).toEqual([true, false]);
    expect(rows(false).map((r) => r.focusable)).toEqual([false, false]);
  });
});

describe("whosHereRows photo state (D227)", () => {
  it("passes the photo state through and defaults an older answer to no photo", () => {
    const rows = whosHereRows({
      members: [member({ hasPhoto: true, photoVersion: 3 }), member({ memberId: "m2" })],
      seatViews: {},
      placedCodes: none,
      lobbyShown: false,
    });
    expect(rows.map((r) => [r.hasPhoto, r.photoVersion])).toEqual([
      [true, 3],
      [false, 0],
    ]);
  });
});

describe("presentCount (Online tab count)", () => {
  it("counts lobby (seatless) members, so a lobby is not 0; unknown is undefined", () => {
    const lobby = [
      member({ memberId: "a", seatId: null, seatCode: null }),
      member({ memberId: "b", seatId: null, seatCode: null }),
    ];
    expect(presentCount(lobby)).toBe(2);
    expect(presentCount([member(), ...lobby])).toBe(3);
    expect(presentCount([])).toBe(0);
    expect(presentCount(null)).toBeUndefined();
  });
});
