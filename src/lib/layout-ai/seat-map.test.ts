import { describe, expect, it } from "vitest";
import { isProtected, mapSeats, minimumDeskCount, seatClassOf } from "./seat-map";
import { seat } from "./test-catalog";
import type { DeskSlot } from "./types";

const slot = (i: number, over: Partial<DeskSlot> = {}): DeskSlot => ({
  slotKey: `g:${i}`,
  seatClass: "desk",
  set: seat(1).set,
  ...over,
});
const slots = (n: number) => Array.from({ length: n }, (_, i) => slot(i));
const ids = (m: ReturnType<typeof mapSeats>) => m.assigned.map((a) => a.seat?.id ?? null);

describe("mapSeats", () => {
  it("zero seats: every slot new, nothing removed", () => {
    const m = mapSeats(slots(3), []);
    expect(ids(m)).toEqual([null, null, null]);
    expect(m.removed).toEqual([]);
    expect(m.unplaced).toEqual([]);
    expect(m.shortBy).toBeNull();
  });

  it("more slots than seats: all reused in seq order, extras new", () => {
    const m = mapSeats(slots(4), [seat(3), seat(1), seat(2)]);
    expect(ids(m)).toEqual(["seat-1", "seat-2", "seat-3", null]);
    expect(m.assigned[0].seat).toEqual({ id: "seat-1", code: "A-01", set: seat(1).set });
  });

  it("fewer slots: unprotected surplus removed, highest seq first out", () => {
    const m = mapSeats(slots(2), [seat(1), seat(2), seat(3), seat(4)]);
    expect(ids(m)).toEqual(["seat-1", "seat-2"]);
    expect(m.removed.map((s) => s.id)).toEqual(["seat-3", "seat-4"]);
    expect(m.shortBy).toBeNull();
  });

  it("protected seat at a high seq is kept (reading a) and never removed", () => {
    const seats = [1, 2, 3, 4, 10].map((n) => seat(n, n === 10 ? { hasDevice: true } : {}));
    const m = mapSeats(slots(3), seats);
    expect(ids(m)).toEqual(["seat-1", "seat-2", "seat-10"]);
    expect(m.removed.map((s) => s.id)).toEqual(["seat-3", "seat-4"]);
    expect(minimumDeskCount(seats)).toEqual({ desk: 1, chair: 0, total: 1 });
  });

  it("device-only and pending-only seats are both protected", () => {
    expect(isProtected(seat(1, { hasDevice: true }))).toBe(true);
    expect(isProtected(seat(1, { hasPendingRequest: true }))).toBe(true);
    expect(isProtected(seat(1))).toBe(false);
    const m = mapSeats(slots(2), [
      seat(1),
      seat(2, { hasDevice: true }),
      seat(3, { hasPendingRequest: true }),
    ]);
    expect(ids(m)).toEqual(["seat-2", "seat-3"]);
    expect(m.removed.map((s) => s.id)).toEqual(["seat-1"]);
  });

  it("more protected seats than slots → unplaced + shortBy, nothing protected removed", () => {
    const seats = [
      seat(1, { hasDevice: true }),
      seat(2, { hasDevice: true }),
      seat(3, { hasDevice: true }),
      seat(4),
    ];
    const m = mapSeats(slots(1), seats);
    expect(ids(m)).toEqual(["seat-1"]);
    expect(m.unplaced.map((s) => s.id)).toEqual(["seat-2", "seat-3"]);
    expect(m.removed.map((s) => s.id)).toEqual(["seat-4"]);
    expect(m.shortBy).toEqual({ desk: 2, chair: 0, total: 2 });
  });

  it("chair-only seat with only desk slots → unplaced, shortBy.chair", () => {
    const m = mapSeats(slots(2), [seat(1, { mode: "chair", hasDevice: true }), seat(2)]);
    expect(ids(m)).toEqual(["seat-2", null]);
    expect(m.unplaced.map((s) => s.id)).toEqual(["seat-1"]);
    expect(m.shortBy).toEqual({ desk: 0, chair: 1, total: 1 });
    const c = mapSeats([slot(0, { seatClass: "chair" })], [seat(1, { mode: "chair" })]);
    expect(ids(c)).toEqual(["seat-1"]);
  });

  it("reused seat keeps its own set (hidden set, or set differing from slot's set)", () => {
    const own = seat(1, { mode: "desk" });
    const m = mapSeats([slot(0)], [own]);
    expect(m.assigned[0].seat?.set).toEqual(own.set);
    expect(m.assigned[0].seat?.set.setId).toBe("set-desk");
    const hidden = seat(2, { set: { ...seat(2).set, setId: "set-hidden" } });
    expect(mapSeats([slot(0)], [hidden]).assigned[0].seat?.set.setId).toBe("set-hidden");
  });

  it("ties in seq broken by id; inputs not mutated; deterministic", () => {
    const a = { ...seat(1), id: "b", seq: 1 };
    const b = { ...seat(2), id: "a", seq: 1 };
    const seats = [a, b];
    const copy = structuredClone(seats);
    const sl = slots(2);
    const first = mapSeats(sl, seats);
    expect(ids(first)).toEqual(["a", "b"]);
    expect(mapSeats(sl, [...seats].reverse())).toEqual(first);
    expect(seats).toEqual(copy);
  });
});

describe("minimumDeskCount", () => {
  it("minimumDeskCount: none, desk and chair classes counted separately", () => {
    expect(minimumDeskCount([])).toEqual({ desk: 0, chair: 0, total: 0 });
    const seats = [
      seat(1, { hasDevice: true }),
      seat(2, { mode: "desk", hasPendingRequest: true }),
      seat(3, { mode: "chair", hasDevice: true }),
      seat(4),
    ];
    expect(minimumDeskCount(seats)).toEqual({ desk: 2, chair: 1, total: 3 });
    expect(seatClassOf(seats[2].set)).toBe("chair");
  });
});
