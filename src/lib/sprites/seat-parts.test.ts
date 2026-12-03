import { describe, expect, it } from "vitest";
import { STANDARD_SEAT_SHAPE, type SeatShape } from "@/lib/seat-sets/shape";
import type { Rotation } from "./layout";
import { chairFor, seatParts } from "./seat-parts";
import type { Direction } from "./types";

const DIRS: Direction[] = ["s", "n", "e", "w"];
const DESK: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
const CHAIR: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
const p = (rotation: Rotation = 0) => ({ x: 4, y: 3, rotation });

describe("chairFor", () => {
  it("returns the same keys without a chair key as the Standard chair", () => {
    expect(chairFor({ x: 4, y: 3 }, [2, 1], "s")).toEqual({ x: 4, y: 4, key: "chair.office.n" });
    expect(chairFor({ x: 4, y: 3 }, [2, 1], "n")).toEqual({ x: 4, y: 2, key: "chair.office.s" });
    expect(chairFor({ x: 4, y: 3 }, [1, 2], "e")).toEqual({ x: 5, y: 3, key: "chair.office.w" });
    expect(chairFor({ x: 4, y: 3 }, [1, 2], "w")).toEqual({ x: 3, y: 3, key: "chair.office.e" });
  });
});

describe("seatParts", () => {
  it("Standard: chair and spot equal chairFor, box is the desk, pose sit", () => {
    for (const dir of DIRS) {
      const fp: [number, number] = dir === "s" || dir === "n" ? [2, 1] : [1, 2];
      const c = chairFor({ x: 4, y: 3 }, fp, dir);
      const parts = seatParts(p(), STANDARD_SEAT_SHAPE, fp, dir);
      expect(parts.chair).toEqual(c);
      expect(parts.spot).toEqual({ x: c.x, y: c.y, dir: c.key.slice(-1), pose: "sit" });
      expect(parts.box).toEqual({ x: 4, y: 3, w: fp[0], d: fp[1] });
      expect(parts.desk).toEqual({ key: "desk.single", x: 4, y: 3, w: fp[0], d: fp[1] });
    }
  });

  it("desk-only: same spot as Standard, no chair, pose stand, box is the desk", () => {
    const std = seatParts(p(), STANDARD_SEAT_SHAPE, [2, 1], "s");
    const d = seatParts(p(), DESK, [2, 1], "s");
    expect(d.chair).toBeNull();
    expect(d.spot).toEqual({ ...std.spot, pose: "stand" });
    expect(d.box).toEqual(std.box);
    expect(d.anchorKey).toBe("desk.single");
  });

  it("chair-only at 0/90/180/270: no desk, 1 x 1 box at the anchor, frame faces the rotation", () => {
    const frames: [Rotation, string][] = [
      [0, "chair.office.s"],
      [90, "chair.office.e"],
      [180, "chair.office.n"],
      [270, "chair.office.w"],
    ];
    for (const [rotation, key] of frames) {
      const c = seatParts(p(rotation), CHAIR, [1, 1], "s");
      expect(c.desk).toBeNull();
      expect(c.box).toEqual({ x: 4, y: 3, w: 1, d: 1 });
      expect(c.chair).toEqual({ key, x: 4, y: 3 });
      expect(c.spot).toEqual({ x: 4, y: 3, dir: key.slice(-1), pose: "sit" });
      expect(c.anchorKey).toBe("chair.office");
    }
  });
});
