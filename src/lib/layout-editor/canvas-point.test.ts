import { describe, expect, it } from "vitest";
import { canvasCell, canvasTile, clampTile } from "./canvas-point";
import { screenEdge } from "@/lib/sprites/zoom";

const bounds = { x: 0, y: 0, w: 320, h: 256 };

describe("canvasTile", () => {
  it("maps an offset to a tile at zoom 2, 3, 4", () => {
    expect(canvasTile({ x: 64, y: 0 }, bounds, 2, 10, 8)).toEqual({ x: 1, y: 0 });
    expect(canvasTile({ x: 95, y: 96 }, bounds, 3, 10, 8)).toEqual({ x: 0, y: 1 });
    expect(canvasTile({ x: 255, y: 128 }, bounds, 4, 10, 8)).toEqual({ x: 1, y: 1 });
  });

  it("adds negative bounds.x/y (sprite overhang) before converting", () => {
    const b = { x: -32, y: -64, w: 352, h: 320 };
    expect(canvasTile({ x: 64, y: 128 }, b, 2, 10, 8)).toEqual({ x: 0, y: 0 });
    expect(canvasTile({ x: 128, y: 128 }, b, 2, 10, 8)).toEqual({ x: 1, y: 0 });
    expect(canvasTile({ x: 0, y: 0 }, b, 2, 10, 8)).toBeNull();
  });

  it("returns null left of / above / past the room", () => {
    expect(canvasTile({ x: -1, y: 10 }, bounds, 2, 10, 8)).toBeNull();
    expect(canvasTile({ x: 10, y: -1 }, bounds, 2, 10, 8)).toBeNull();
    expect(canvasTile({ x: 640, y: 10 }, bounds, 2, 10, 8)).toBeNull();
    expect(canvasTile({ x: 10, y: 512 }, bounds, 2, 10, 8)).toBeNull();
    expect(canvasTile({ x: 639, y: 511 }, bounds, 2, 10, 8)).toEqual({ x: 9, y: 7 });
  });
});

describe("canvasCell and clampTile", () => {
  it("canvasCell adds negative bounds and is not clamped (negative and past-the-room cells); clampTile clamps into 0..w-1 and 0..h-1", () => {
    const b = { x: -32, y: -64, w: 352, h: 320 };
    expect(canvasCell({ x: 0, y: 0 }, b, 2)).toEqual({ x: -1, y: -2 });
    expect(canvasCell({ x: 1000, y: 1000 }, bounds, 2)).toEqual({ x: 15, y: 15 });
    expect(clampTile({ x: -1, y: -2 }, 10, 8)).toEqual({ x: 0, y: 0 });
    expect(clampTile({ x: 15, y: 15 }, 10, 8)).toEqual({ x: 9, y: 7 });
    expect(clampTile({ x: 3, y: 4 }, 10, 8)).toEqual({ x: 3, y: 4 });
  });
});

describe("canvasCell at a fractional zoom", () => {
  it("maps each tile edge pixel to the tile whose painted pixels contain it", () => {
    for (const bx of [0, -40]) {
      const b = { x: bx, y: bx, w: 640, h: 640 };
      for (const z of [1.1, 1.3, 2.7, 3.3]) {
        for (let t = 0; t < 20; t++) {
          const edge = screenEdge(t * 32, bx, z);
          if (edge > 0) {
            expect(canvasCell({ x: edge - 1, y: edge - 1 }, b, z)).toEqual({ x: t - 1, y: t - 1 });
          }
          expect(canvasCell({ x: edge, y: edge }, b, z)).toEqual({ x: t, y: t });
        }
      }
    }
  });
});
