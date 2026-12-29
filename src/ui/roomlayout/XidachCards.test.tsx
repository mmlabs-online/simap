import { describe, expect, it, vi } from "vitest";
import { xidachScene } from "@/lib/xidach/scene";
import { roundViewFor } from "@/lib/xidach/view";
import { cardTable } from "@/lib/xidach/table-art";
import { dealtFixture, FIXTURE_NOW, roomStateFixture } from "../xidach/xidach-fixtures";
import type { Atlas } from "./loadAtlas";

// The component without a renderer: the effect runs at once on a canvas that records nothing.
const canvas = vi.hoisted(() => ({
  width: 0,
  height: 0,
  getContext: () =>
    new Proxy({} as Record<string, unknown>, {
      get: (target, name: string) => (name in target ? target[name] : () => {}),
    }),
}));
vi.mock("react", () => ({
  useState: (v: unknown) => [v, () => {}],
  useRef: () => ({ current: canvas }),
  useEffect: (run: () => void) => void run(),
}));
const erased = vi.hoisted(() => vi.fn());
vi.mock("./paint", () => ({ eraseMask: erased }));
// The effect of the pixel ratio needs a window.
vi.stubGlobal("window", { devicePixelRatio: 1 });
vi.stubGlobal("Path2D", class {});

import { XidachCards } from "./XidachCards";

const NOW = Date.parse(FIXTURE_NOW);
const scene = xidachScene(
  { ...roomStateFixture, round: roundViewFor("nobody", dealtFixture(), NOW) },
  NOW,
)!;
const op = (x: number, y: number) =>
  ({ type: "placeholder", layer: "furniture", x, y, w: 32, h: 32 }) as const;

describe("XidachCards", () => {
  it("cuts the cards only at what stands in front of the table", () => {
    const table = { x: 64, y: 96, w: 96, h: 64 };
    const front = op(64, 128);
    XidachCards({
      scene,
      table,
      line: table.y + table.h,
      bounds: { x: 0, y: 0, w: 320, h: 320 },
      zoom: 1,
      atlas: {} as Atlas,
      occluders: [
        { baseY: 224, op: front },
        { baseY: 96, op: op(64, 64) },
      ],
    });
    expect(erased).toHaveBeenCalledTimes(1);
    expect(erased.mock.calls[0]![2]).toEqual([front]);
  });

  it("on the 7 x 5 set the set's own picture, at its bottom edge, does not erase the cards", () => {
    erased.mockClear();
    const { area, line } = cardTable({ x: 64, y: 96, w: 224, h: 160 });
    XidachCards({
      scene,
      table: area,
      line,
      bounds: { x: 0, y: 0, w: 320, h: 320 },
      zoom: 1,
      atlas: {} as Atlas,
      occluders: [{ baseY: line, op: { ...op(64, 80), w: 224, h: 176 } }],
    });
    expect(erased).not.toHaveBeenCalled();
  });
});
