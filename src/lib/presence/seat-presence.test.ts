import { describe, expect, it } from "vitest";
import type { SeatView } from "@/lib/sprites/layout";
import { seatKeyed, seatPresenceMap } from "./seat-presence";
import type { SeatedMember } from "./types";

const view = (p: Partial<SeatView> = {}): SeatView => ({
  state: "occupied",
  avatarSeed: null,
  name: null,
  look: null,
  ...p,
});
const member = (memberId: string, seatId: string): SeatedMember => ({
  memberId,
  displayName: memberId,
  seatId,
  seatCode: seatId.toUpperCase(),
  checkedInAt: "2026-03-06T01:30:00Z",
  source: "self",
  status: null,
});

describe("seatPresenceMap", () => {
  it("occupant with a presence row of that member is present; without a row away; no occupant absent", () => {
    const views = {
      a: view({ avatarSeed: "m1" }),
      b: view({ avatarSeed: "m2" }),
      c: view({ state: "empty" }),
    };
    expect(seatPresenceMap(views, [member("m1", "a")])).toEqual({ a: "present", b: "away" });
  });

  it("a row for a seat that is not in the layout is ignored; a row on a seat of another occupant leaves it away", () => {
    const views = { a: view({ avatarSeed: "m1" }) };
    expect(seatPresenceMap(views, [member("m1", "zzz")])).toEqual({ a: "away" });
    expect(seatPresenceMap(views, [member("m9", "a")])).toEqual({ a: "away" });
  });

  it("pending and cannot seats with an occupant follow the same rule", () => {
    const views = {
      a: view({ state: "pending", avatarSeed: "m1" }),
      b: view({ state: "cannot", avatarSeed: "m2" }),
    };
    expect(seatPresenceMap(views, [member("m2", "b")])).toEqual({ a: "away", b: "present" });
  });
});

describe("seatKeyed", () => {
  it("maps member values to their seat; seatless members and seats outside the layout are skipped", () => {
    const byMember = { m1: "x", m2: "y", m3: "z", m4: "w" };
    const members = [
      { memberId: "m1", seatId: "s1" },
      { memberId: "m2", seatId: null },
      { memberId: "m3", seatId: "far" },
    ];
    expect(seatKeyed(byMember, members, new Set(["s1", "s2"]))).toEqual({ s1: "x" });
    expect(seatKeyed({}, members, new Set(["s1"]))).toEqual({});
  });
});
