import { describe, expect, it } from "vitest";
import { parsePositionWrite } from "./position";

const bad = (v: unknown) => expect(parsePositionWrite(v)).toEqual({ ok: false });

describe("parsePositionWrite", () => {
  it("accepts a move, with and without sit", () => {
    expect(parsePositionWrite({ x: 1, y: 2 })).toEqual({
      ok: true,
      value: { kind: "move", x: 1, y: 2 },
    });
    expect(parsePositionWrite({ x: 0, y: 0, sit: true })).toEqual({
      ok: true,
      value: { kind: "move", x: 0, y: 0, sit: true },
    });
  });
  it("SIM-298: anySpot is only `true`, only with sit: true, never with reset", () => {
    expect(parsePositionWrite({ x: 1, y: 2, sit: true, anySpot: true })).toEqual({
      ok: true,
      value: { kind: "move", x: 1, y: 2, sit: true, anySpot: true },
    });
    bad({ x: 1, y: 2, sit: true, anySpot: false });
    bad({ x: 1, y: 2, sit: true, anySpot: "true" });
    bad({ x: 1, y: 2, anySpot: true });
    bad({ x: 1, y: 2, sit: false, anySpot: true });
    bad({ reset: true, anySpot: true });
  });
  it("accepts reset", () => {
    expect(parsePositionWrite({ reset: true })).toEqual({ ok: true, value: { kind: "reset" } });
  });
  it("refuses reset:false and reset mixed with a move", () => {
    bad({ reset: false });
    bad({ reset: true, x: 1, y: 1 });
  });
  it("refuses non-integer, non-number and huge coordinates", () => {
    bad({ x: 1.5, y: 1 });
    bad({ x: "1", y: 1 });
    bad({ x: Number.NaN, y: 1 });
    bad({ x: 1, y: 1e20 });
    bad({ x: 1 });
  });
  it("leaves bounds to the grid: a negative integer parses", () => {
    expect(parsePositionWrite({ x: -1, y: -5 }).ok).toBe(true);
  });
  it("refuses a non-boolean sit and unknown keys", () => {
    bad({ x: 1, y: 1, sit: "yes" });
    bad({ x: 1, y: 1, memberId: "m" });
  });
  it("refuses non-objects", () => {
    bad(null);
    bad([]);
    bad("x");
    bad(3);
  });
});
