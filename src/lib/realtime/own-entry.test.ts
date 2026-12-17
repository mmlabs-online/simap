import { describe, expect, it } from "vitest";
import type { SeatedMember } from "@/lib/presence/types";
import { ownForeign, ownMemberIdOf, ownPosition, ownRemoteFor } from "./own-entry";

const member = (memberId: string, seatId: string) =>
  ({ memberId, seatId, displayName: memberId, seatCode: seatId }) as unknown as SeatedMember;
const members = [member("m1", "s1"), member("m2", "s2")];
const positions = [
  { memberId: "m1", x: 3, y: 4, sit: false },
  { memberId: "m2", x: 5, y: 6, sit: true },
];
const mv = { kind: "move", x: 3, y: 4, sit: false } as const;

describe("ownPosition", () => {
  it("finds the own entry by the member id", () => {
    expect(ownPosition(positions, members, "m2")).toEqual({ x: 5, y: 6, sit: true });
  });
  it("returns null when the own member has no entry and undefined when the member is not in presence", () => {
    expect(ownPosition([positions[1]], members, "m1")).toBeNull();
    expect(ownPosition(positions, members, "m9")).toBeUndefined();
  });
  it("finds the member by id, whatever their seat (seat changed, seatless)", () => {
    const moved = [member("m1", "s7"), { memberId: "m3", seatId: null }];
    expect(ownPosition(positions, moved, "m1")).toEqual({ x: 3, y: 4, sit: false });
    expect(ownPosition([{ memberId: "m3", x: 1, y: 2, sit: false }], moved, "m3")).toEqual({
      x: 1,
      y: 2,
      sit: false,
    });
  });
});

describe("ownMemberIdOf", () => {
  const seatViews = { s1: { avatarSeed: "m1" }, s2: { avatarSeed: null } };
  it("chat identity wins; else the own seat view's avatar seed; else null", () => {
    expect(ownMemberIdOf({ chatMemberId: "mc", seatId: "s1", seatViews })).toBe("mc");
    expect(ownMemberIdOf({ chatMemberId: null, seatId: "s1", seatViews })).toBe("m1");
    expect(ownMemberIdOf({ chatMemberId: null, seatId: "s2", seatViews })).toBeNull();
    expect(ownMemberIdOf({ chatMemberId: null, seatId: null, seatViews })).toBeNull();
    expect(ownMemberIdOf({ chatMemberId: null, seatId: "s1", seatViews: undefined })).toBeNull();
  });
});

describe("ownForeign", () => {
  const entry = { x: 3, y: 4, sit: false };
  it("returns the server entry when it differs from the last ack on a stable read", () => {
    expect(ownForeign({ entry, ack: { kind: "reset" }, stable: true })).toEqual(mv);
    expect(ownForeign({ entry, ack: { ...mv, x: 9 }, stable: true })).toEqual(mv);
  });
  it("ignores an entry equal to the last ack", () => {
    expect(ownForeign({ entry, ack: mv, stable: true })).toBeNull();
    expect(ownForeign({ entry: null, ack: { kind: "reset" }, stable: true })).toBeNull();
  });
  it("returns null when the read is not stable or the member is not in presence", () => {
    expect(ownForeign({ entry, ack: { kind: "reset" }, stable: false })).toBeNull();
    expect(ownForeign({ entry: undefined, ack: mv, stable: true })).toBeNull();
  });
  it("a fresh tab (ack null) adopts the server entry on a stable read (BUG-022)", () => {
    expect(ownForeign({ entry, ack: null, stable: true })).toEqual(mv);
    expect(ownForeign({ entry: null, ack: null, stable: true })).toBeNull();
    expect(ownForeign({ entry, ack: null, stable: false })).toBeNull();
    expect(ownForeign({ entry: undefined, ack: null, stable: true })).toBeNull();
  });
  it("maps a missing entry to reset", () => {
    expect(ownForeign({ entry: null, ack: mv, stable: true })).toEqual({ kind: "reset" });
  });
});

describe("ownForeign after an adoption", () => {
  const X = { x: 4, y: 2, sit: false };
  const Y = { x: 1, y: 1, sit: false };
  const yw = { kind: "move", x: 1, y: 1, sit: false } as const;
  const xw = { kind: "move", x: 4, y: 2, sit: false } as const;
  it("ack reset, adopt X: an entry back to null is a reset again", () => {
    expect(ownForeign({ entry: X, ack: { kind: "reset" }, stable: true })).toEqual(xw);
    expect(ownForeign({ entry: null, ack: xw, stable: true })).toEqual({ kind: "reset" });
  });
  it("ack Y, adopt X: an entry Y is the Y move again", () => {
    expect(ownForeign({ entry: X, ack: yw, stable: true })).toEqual(xw);
    expect(ownForeign({ entry: Y, ack: xw, stable: true })).toEqual(yw);
  });
});

describe("ownRemoteFor (BUG-022)", () => {
  const base = {
    steer: true,
    memberId: "m1",
    members,
    positions,
    ack: null,
    stable: true,
  };
  it("returns null until the map is mounted, then the entry", () => {
    expect(ownRemoteFor({ ...base, mapReady: false })).toBeNull();
    expect(ownRemoteFor({ ...base, mapReady: true })).toEqual(mv);
  });
  it("returns null without steering, a member id or members", () => {
    expect(ownRemoteFor({ ...base, mapReady: true, steer: false })).toBeNull();
    expect(ownRemoteFor({ ...base, mapReady: true, memberId: null })).toBeNull();
    expect(ownRemoteFor({ ...base, mapReady: true, members: null })).toBeNull();
  });
});
