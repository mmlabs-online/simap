import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ set: [] as number[] }));
// The component without a renderer, so its handlers can be called.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState: (v: unknown) => [v, (n: number) => state.set.push(n)],
}));

import { XidachNames, type ChairName } from "./XidachNames";

const places: ChairName[] = [0, 1, 2].map((chair, i) => ({
  chair,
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
    const own = places[1]!.chair;
    const rows = (
      XidachNames({ places, mapWidth: 600, own }) as ReactElement<{ children: Button[] }>
    ).props.children;
    expect(
      rows.map((b) => b.props.children[0]!.props.className.includes("pointer-events-auto")),
    ).toEqual(places.map((p) => p.chair !== own));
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

describe("XidachNames with the tags of the seated (GAM-16)", () => {
  const mixed: ChairName[] = [
    { ...places[0]!, chair: 0 },
    { ...places[1]!, chair: 2, name: "Vy", followKey: "desk-7", grow: "down" },
    { ...places[2]!, chair: 2, name: "Bình", guest: true },
  ];
  const rows = (own?: number) =>
    (XidachNames({ places: mixed, mapWidth: 600, own }) as ReactElement<{ children: Button[] }>)
      .props.children;
  type Props = Record<string, unknown>;

  it("is one group with one tab stop over both kinds", () => {
    expect(rows().map((b) => b.props.tabIndex)).toEqual([0, -1, -1]);
    expect(rows().map((b) => (b.props as unknown as Props)["data-follow-tag"])).toEqual([
      undefined,
      "desk-7",
      undefined,
    ]);
  });

  it("shows a tag in the dark tag colours with the full name on hover and focus", () => {
    const [pill, full] = rows()[1]!.props.children;
    for (const span of [pill!, full!]) expect(span.props.className).toContain("bg-text-primary");
    expect(full!.props.children).toBe("Vy");
    expect(full!.props.className).toContain("group-hover:block group-focus:block");
    expect(rows()[0]!.props.children[0]!.props.className).toContain("bg-surface");
  });

  it("lets a click through the own place name only, never through the own tag", () => {
    const takes = (own: number) =>
      rows(own).map((b) => b.props.children[0]!.props.className.includes("pointer-events-auto"));
    expect(takes(0)).toEqual([false, true, true]);
    expect(takes(2)).toEqual([true, true, false]);
  });

  it("keeps the button of a chair when its place name turns into a tag", () => {
    const key = (p: ChairName) =>
      (XidachNames({ places: [p], mapWidth: 600 }) as ReactElement<{ children: Button[] }>).props
        .children[0]!.key;
    const place = { ...places[0]!, chair: 4 };
    expect(key({ ...place, followKey: "m" })).toBe(key(place));
    expect(new Set(rows().map((b) => b.key)).size).toBe(3);
  });
});
