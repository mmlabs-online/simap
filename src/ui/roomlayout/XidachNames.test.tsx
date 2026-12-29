import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { NamePlace } from "@/lib/xidach/name-places";

const state = vi.hoisted(() => ({ set: [] as number[] }));
// The component without a renderer, so its handlers can be called.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState: (v: unknown) => [v, (n: number) => state.set.push(n)],
}));

import { XidachNames } from "./XidachNames";

const places: NamePlace[] = [null, 1, 2].map((seat, i) => ({
  seat,
  name: `Nguyễn Hoàng Phương Thảo ${i}`,
  box: { x: i * 200, y: 0, w: 120, h: 16 },
  grow: "up",
}));

type Button = ReactElement<{
  tabIndex: number;
  className: string;
  onClick: (e: unknown) => void;
  onKeyDown: (e: unknown) => void;
  children: ReactElement<{ className: string; children: string }>[];
}>;
const buttons = () =>
  (XidachNames({ places, mapWidth: 600 }) as ReactElement<{ children: Button[] }>).props.children;

const press = (i: number, key: string) => {
  const focused: number[] = [];
  const e = {
    key,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    currentTarget: {
      parentElement: {
        querySelectorAll: () => places.map((_, j) => ({ focus: () => focused.push(j) })),
      },
    },
  };
  buttons()[i]!.props.onKeyDown(e);
  return { focused, prevented: e.preventDefault.mock.calls.length };
};

describe("XidachNames", () => {
  it("is nothing without places", () => {
    expect(XidachNames({ places: [], mapWidth: 600 })).toBeNull();
  });

  it("has one tab stop, and each name shortened with the full text on hover and focus", () => {
    const all = buttons();
    expect(all.map((b) => b.props.tabIndex)).toEqual([0, -1, -1]);
    const [short, full] = all[0]!.props.children;
    expect(short!.props.className).toContain("truncate");
    expect(full!.props.children).toBe(places[0]!.name);
    expect(full!.props.className).toContain("group-hover:block group-focus:block");
    expect(full!.props.className).toContain("left-0");
    expect(all[2]!.props.children[1]!.props.className).toContain("right-0");
  });

  it("takes the pointer on the name only, so a click beside it reaches the map", () => {
    for (const b of buttons()) {
      const [pill, full] = b.props.children;
      expect(b.props.className.split(" ")).toContain("pointer-events-none");
      expect(pill!.props.className.split(" ")).toContain("pointer-events-auto");
      expect(full!.props.className.split(" ")).toContain("pointer-events-none");
    }
  });

  it("lets a click on the viewer's own name through to the chair (GAM-16)", () => {
    const own = places[1]!.seat ?? 0;
    const rows = (
      XidachNames({ places, mapWidth: 600, own }) as ReactElement<{ children: Button[] }>
    ).props.children;
    expect(
      rows.map((b) => b.props.children[0]!.props.className.includes("pointer-events-auto")),
    ).toEqual(places.map((p) => (p.seat ?? 0) !== own));
  });

  it("moves between the names with the arrow keys, and leaves other keys alone", () => {
    expect(press(0, "ArrowRight").focused).toEqual([1]);
    expect(press(0, "ArrowUp").focused).toEqual([2]);
    expect(press(1, "ArrowDown").focused).toEqual([2]);
    expect(press(0, "Enter")).toEqual({ focused: [], prevented: 0 });
  });

  it("a tap focuses the name and goes no further, so it does not walk", () => {
    const e = { stopPropagation: vi.fn(), currentTarget: { focus: vi.fn() } };
    buttons()[1]!.props.onClick(e);
    expect(e.stopPropagation).toHaveBeenCalled();
    expect(e.currentTarget.focus).toHaveBeenCalled();
  });
});
