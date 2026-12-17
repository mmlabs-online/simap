import { describe, expect, it } from "vitest";
import { samePresence, type PresenceStamp } from "./stamp";

const a: PresenceStamp = { id: "p1", roomId: "r1", seatId: "s1", checkedInAt: "t1" };

describe("samePresence", () => {
  it("equal stamps match; differs on id, roomId, seatId (incl. null vs id) or checkedInAt", () => {
    expect(samePresence(a, { ...a })).toBe(true);
    expect(samePresence(a, { ...a, id: "p2" })).toBe(false);
    expect(samePresence(a, { ...a, roomId: "r2" })).toBe(false);
    expect(samePresence(a, { ...a, seatId: "s2" })).toBe(false);
    expect(samePresence(a, { ...a, seatId: null })).toBe(false);
    expect(samePresence({ ...a, seatId: null }, { ...a, seatId: null })).toBe(true);
    expect(samePresence(a, { ...a, checkedInAt: "t2" })).toBe(false);
  });
});
