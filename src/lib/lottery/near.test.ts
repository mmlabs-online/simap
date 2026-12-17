import { describe, expect, it } from "vitest";
import { chebyshevToRect, isNearKiosk, memberTile } from "./near";

const K = { x: 5, y: 5, w: 1, h: 1 };

describe("chebyshevToRect", () => {
  it("measures the larger axis distance, 0 inside the rect", () => {
    expect(chebyshevToRect({ x: 5, y: 5 }, K)).toBe(0);
    expect(chebyshevToRect({ x: 7, y: 7 }, K)).toBe(2);
    expect(chebyshevToRect({ x: 8, y: 5 }, K)).toBe(3);
    expect(chebyshevToRect({ x: 0, y: 0 }, { x: 0, y: 0, w: 1, h: 1 })).toBe(0);
    expect(chebyshevToRect({ x: -1, y: -1 }, { x: 0, y: 0, w: 1, h: 1 })).toBe(1);
    expect(chebyshevToRect({ x: 2, y: 9 }, K)).toBe(4);
  });
  it("measures to the nearest tile of a 2x2 rect", () => {
    const r = { x: 4, y: 4, w: 2, h: 2 };
    expect(chebyshevToRect({ x: 5, y: 5 }, r)).toBe(0);
    expect(chebyshevToRect({ x: 7, y: 5 }, r)).toBe(2);
  });
});

describe("isNearKiosk", () => {
  it("the 5 x 5 area around a 1x1 kiosk is near; every tile at distance 3 is not", () => {
    let near = 0;
    for (let x = 0; x < 12; x++) {
      for (let y = 0; y < 12; y++) {
        const d = Math.max(Math.abs(x - 5), Math.abs(y - 5));
        const ok = isNearKiosk({ x, y }, K);
        expect(ok).toBe(d <= 2);
        if (ok && d > 0) near++;
      }
    }
    expect(near).toBe(24);
  });
});

describe("isNearKiosk with a 2 x 1 kiosk (D214)", () => {
  const wide = { x: 5, y: 5, w: 2, h: 1 };
  it("is measured to the nearest of the two tiles", () => {
    expect(isNearKiosk({ x: 8, y: 5 }, wide)).toBe(true);
    expect(isNearKiosk({ x: 3, y: 5 }, wide)).toBe(true);
    expect(isNearKiosk({ x: 9, y: 5 }, wide)).toBe(false);
    expect(isNearKiosk({ x: 2, y: 5 }, wide)).toBe(false);
    expect(isNearKiosk({ x: 6, y: 7 }, wide)).toBe(true);
    expect(isNearKiosk({ x: 6, y: 8 }, wide)).toBe(false);
  });
});

describe("memberTile", () => {
  const active = { id: "p1", roomId: "r1", seatId: "s1", checkedInAt: "t1" };
  const entry = { x: 3, y: 4, layoutVersion: 2, presence: { ...active } };
  const seatSpot = { x: 9, y: 9 };
  it("a matching live entry gives its tile", () => {
    expect(memberTile({ entry, active, layoutVersion: 2, seatSpot })).toEqual({ x: 3, y: 4 });
  });
  it("a stale entry gives the seat spot", () => {
    for (const presence of [
      { ...active, id: "p2" },
      { ...active, seatId: "s2" },
      { ...active, roomId: "r2" },
      { ...active, checkedInAt: "t2" },
    ]) {
      expect(
        memberTile({ entry: { ...entry, presence }, active, layoutVersion: 2, seatSpot }),
      ).toEqual(seatSpot);
    }
    expect(memberTile({ entry, active, layoutVersion: 3, seatSpot })).toEqual(seatSpot);
  });
  it("no entry gives the seat spot, and null without one", () => {
    expect(memberTile({ entry: null, active, layoutVersion: 2, seatSpot })).toEqual(seatSpot);
    expect(memberTile({ entry: null, active, layoutVersion: 2, seatSpot: null })).toBeNull();
  });
});
