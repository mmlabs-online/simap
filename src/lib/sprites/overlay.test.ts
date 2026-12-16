import { describe, expect, it } from "vitest";
import { PRESENCE_DOT, STATUS_DOT, overlayFor, tagPlacement } from "./overlay";

describe("PRESENCE_DOT", () => {
  it("reuses the seat-state colours: present = occupied, away = empty", () => {
    expect(PRESENCE_DOT.present).toBe(STATUS_DOT.occupied);
    expect(PRESENCE_DOT.away).toBe(STATUS_DOT.empty);
  });
});

describe("overlayFor", () => {
  it("maps each of the five states", () => {
    expect(overlayFor("empty", [2, 1])).toEqual([]);
    expect(overlayFor("occupied", [2, 1])).toEqual([]);
    expect(overlayFor("pending", [2, 1])).toEqual([
      { key: "state.pending", target: "chair", tile: [0, 0], offset: [0, -24] },
    ]);
    expect(overlayFor("cannot", [2, 1])).toEqual([
      { key: "state.cannot", target: "desk", tile: [0, 0], offset: [0, -8] },
    ]);
    expect(overlayFor("mine", [1, 1])).toEqual([]);
  });

  it("mine has no sprite overlay (its tint is one rect op)", () => {
    for (const fp of [
      [1, 1],
      [2, 1],
      [1, 2],
    ] as [number, number][]) {
      expect(overlayFor("mine", fp)).toEqual([]);
    }
  });
});

describe("overlayFor on a 1x1 chair-only box", () => {
  it("a centred cannot sign, pending on the chair", () => {
    expect(overlayFor("cannot", [1, 1])[0]).toMatchObject({ tile: [0, 0], offset: [0, -8] });
    expect(overlayFor("pending", [1, 1])[0].target).toBe("chair");
  });
});

describe("tagPlacement", () => {
  it("tag flips below when tileY < 2", () => {
    expect(tagPlacement(0, 300, 600).side).toBe("below");
    expect(tagPlacement(1, 300, 600).side).toBe("below");
    expect(tagPlacement(2, 300, 600).side).toBe("above");
  });

  it("tag aligns start or end near the left and right edges", () => {
    expect(tagPlacement(5, 79, 600).align).toBe("start");
    expect(tagPlacement(5, 80, 600).align).toBe("center");
    expect(tagPlacement(5, 521, 600).align).toBe("end");
    expect(tagPlacement(5, 520, 600).align).toBe("center");
  });
});
