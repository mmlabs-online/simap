import { describe, expect, it } from "vitest";
import type { Rect } from "./placement";
import {
  CHAR_W,
  GAP,
  PILL_COMPACT_W,
  PILL_H,
  PILL_PAD,
  pillWidth,
  TAG_H,
  TAG_MAX,
  TAG_MIN,
  TAG_SHORT,
  layoutTags,
  openTagRect,
  tagWidth,
  type PlacedTag,
  type TagSeat,
} from "./tag-layout";

/** A seat whose character head is at the top of tile (col, row), 32 px tiles. */
const seat = (id: string, col: number, row: number, text: string, z = 1): TagSeat => ({
  id,
  ax: (col * 32 + 16) * z,
  ay: row * 32 * z,
  text,
});
const rectOf = (t: PlacedTag): Rect => ({ x: t.left, y: t.top, w: t.width, h: TAG_H });
const hit = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const noOverlap = (tags: PlacedTag[], obstacles: Rect[] = []) => {
  const rects = tags.map(rectOf);
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) expect(hit(rects[i], rects[j])).toBe(false);
    for (const o of obstacles) expect(hit(rects[i], o)).toBe(false);
  }
};
const inside = (t: PlacedTag, area: { w: number; h: number }) => {
  expect(t.left).toBeGreaterThanOrEqual(0);
  expect(t.top).toBeGreaterThanOrEqual(0);
  expect(t.left + t.width).toBeLessThanOrEqual(area.w);
  expect(t.top + TAG_H).toBeLessThanOrEqual(area.h);
};

describe("tagWidth", () => {
  it("counts code points of the NFC name and caps at 160 with truncated", () => {
    // "Nguyễn Thị Ánh" is 14 characters, also when typed as combining marks.
    const nfd = "Nguyễn Thị Ánh".normalize("NFD");
    expect(tagWidth(nfd)).toEqual(tagWidth("Nguyễn Thị Ánh"));
    expect(tagWidth("Nguyễn Thị Ánh").width).toBe(14 * 7 + 34);
    expect(tagWidth("Nguyễn Thị Ánh").truncated).toBe(false);
    const long = tagWidth("x".repeat(60));
    expect(long).toEqual({ width: TAG_MAX, truncated: true });
  });
});

const PW = pillWidth("need help");
const pilled = (id: string, col: number, row: number, text: string, z = 1): TagSeat => ({
  ...seat(id, col, row, text, z),
  pillW: PW,
});
const pillRect = (t: PlacedTag): Rect => ({
  x: t.pill!.left,
  y: t.pill!.top,
  w: t.pill!.width,
  h: PILL_H,
});
const blocks = (tags: PlacedTag[]) =>
  tags.flatMap((t) => (t.pill ? [rectOf(t), pillRect(t)] : [rectOf(t)]));
const noBlockOverlap = (tags: PlacedTag[], obstacles: Rect[] = []) => {
  const rects = blocks(tags);
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) expect(hit(rects[i], rects[j])).toBe(false);
    for (const o of obstacles) expect(hit(rects[i], o)).toBe(false);
  }
};

describe("status pill (PRE-10, D172)", () => {
  const area = { w: 8 * 32, h: 6 * 32 };
  it("pillWidth: need help is the widest; caps none (labels fixed)", () => {
    expect(pillWidth("need help")).toBe(9 * CHAR_W + PILL_PAD);
    for (const l of ["busy", "in call", "chill"]) expect(pillWidth(l)).toBeLessThan(PW);
    expect(PILL_COMPACT_W).toBeLessThan(pillWidth("busy"));
  });
  it("a lone tag with a pill: pill centred on the tag, bottom at tag.top - GAP", () => {
    const [t] = layoutTags({ seats: [pilled("a", 3, 3, "Lee")], area });
    expect(t.pill).toEqual({
      left: Math.round(t.left + t.width / 2 - PW / 2),
      top: t.top - GAP - PILL_H,
      width: PW,
      compact: false,
    });
  });
  it("two adjacent seats with pills (Vietnamese names): no tag/pill overlaps any other tag/pill", () => {
    const tags = layoutTags({
      seats: [pilled("a", 3, 3, "Nguyễn Thị Ánh"), pilled("b", 4, 3, "Trần Văn Bình")],
      area,
    });
    noBlockOverlap(tags);
  });
  it("row 1 of a pilled seat clears row 0's pill (block step)", () => {
    const tags = layoutTags({
      seats: [pilled("a", 3, 3, "Nguyễn Thị Ánh"), pilled("b", 3, 3, "Trần Văn Bình")],
      area,
    });
    noBlockOverlap(tags);
  });
  it("a tag near the top clamps so its pill stays inside the area (pill.top >= 0)", () => {
    const [t] = layoutTags({ seats: [pilled("a", 2, 0, "Lee")], area });
    expect(t.pill!.top).toBeGreaterThanOrEqual(0);
    expect(t.top).toBeGreaterThanOrEqual(PILL_H + GAP);
  });
  it("pills never cover an obstacle (open-tag rects)", () => {
    const s = pilled("a", 3, 4, "Lee");
    const [free] = layoutTags({ seats: [s], area });
    const obstacle: Rect = {
      x: free.pill!.left,
      y: free.pill!.top,
      w: free.pill!.width,
      h: PILL_H,
    };
    const [moved] = layoutTags({ seats: [s], area, obstacles: [obstacle] });
    noBlockOverlap([moved], [obstacle]);
  });
  it("crowded: the pill goes compact (icon only) before any overlap; impossible density still gives every seat a tag", () => {
    const crowded = { w: 8 * 32, h: 4 * 32 };
    const seats = [3, 5].map((c) => pilled(`s${c}`, c, 1, "Chi"));
    const tags = layoutTags({ seats, area: crowded });
    noBlockOverlap(tags);
    expect(tags.some((t) => t.pill!.compact)).toBe(true);
    const tiny = { w: 8 * 32, h: TAG_H + PILL_H + GAP };
    const dense = layoutTags({
      seats: [0, 1, 2, 3].map((c) => pilled(`d${c}`, c, 1, "Nguyễn Thị Ánh Dương")),
      area: tiny,
    });
    expect(dense).toHaveLength(4);
    for (const t of dense) expect(t.width).toBeGreaterThanOrEqual(TAG_MIN);
  });
  it("seats without pills lay out exactly as before (pill null)", () => {
    const tags = layoutTags({ seats: [seat("a", 3, 3, "Lee")], area });
    expect(tags[0].pill).toBeNull();
    expect(tags[0].top).toBe(3 * 32 - GAP - TAG_H);
  });
});

describe("layoutTags", () => {
  it("a lone seat's tag is centred on the anchor with its bottom at ay - GAP", () => {
    const s = seat("a", 3, 3, "Nguyễn Thị Ánh");
    const [t] = layoutTags({ seats: [s], area: { w: 8 * 32, h: 6 * 32 } });
    expect(t.left).toBe(Math.round(s.ax - t.width / 2));
    expect(t.top).toBe(s.ay - GAP - TAG_H);
  });

  it("two adjacent seats at zoom 1 and 4: both placed above their anchors, no overlap", () => {
    for (const z of [1, 4]) {
      const area = { w: 8 * 32 * z, h: 6 * 32 * z };
      const seats = [seat("a", 3, 3, "Nguyễn Thị Ánh", z), seat("b", 4, 3, "Trần Văn Bình", z)];
      const tags = layoutTags({ seats, area });
      noOverlap(tags);
      tags.forEach((t, i) => {
        inside(t, area);
        expect(t.top + TAG_H).toBeLessThanOrEqual(seats[i].ay - GAP);
      });
    }
  });

  it("crowded tags shrink to TAG_SHORT with truncated=true before stacking further", () => {
    const area = { w: 8 * 64, h: 8 * 32 };
    const seats = [0, 1, 2, 3, 4, 5].map((c) => ({
      id: `s${c}`,
      ax: c * 64 + 32,
      ay: 4 * 32,
      text: `Nguyễn Thị Ánh Dương ${c}`,
    }));
    const tags = layoutTags({ seats, area });
    noOverlap(tags);
    expect(tags.some((t) => t.width === TAG_SHORT && t.truncated)).toBe(true);
    tags.forEach((t, i) => {
      inside(t, area);
      expect(t.top + TAG_H).toBeLessThanOrEqual(seats[i].ay - GAP);
    });
  });

  it("two seats 64 px apart with free room above both get full-width, untruncated tags, no overlap, above their anchors", () => {
    const area = { w: 640, h: 480 };
    const seats: TagSeat[] = [
      { id: "a", ax: 256, ay: 240, text: "Nguyễn Văn An" },
      { id: "b", ax: 320, ay: 240, text: "Nguyễn Văn An" },
    ];
    const tags = layoutTags({ seats, area });
    noOverlap(tags);
    tags.forEach((t, i) => {
      expect(t.width).toBe(tagWidth("Nguyễn Văn An").width);
      expect(t.truncated).toBe(false);
      expect(t.top + TAG_H).toBeLessThanOrEqual(seats[i].ay - GAP);
    });
  });

  it("tags are clamped inside the area at the left and right edges; a top-row tag clamps at y = 0", () => {
    const area = { w: 6 * 32, h: 6 * 32 };
    const [top] = layoutTags({ seats: [seat("a", 2, 0, "Lee")], area });
    expect(top.top).toBe(0);
    const [left, right] = layoutTags({
      seats: [seat("l", 0, 3, "Nguyễn Thị Ánh Dương"), seat("r", 5, 3, "Nguyễn Thị Ánh Dương")],
      area,
    });
    inside(left, area);
    inside(right, area);
    expect(left.left).toBe(0);
    expect(right.left + right.width).toBe(area.w);
  });

  it("tags never cover an obstacle (open-tag rects)", () => {
    const area = { w: 8 * 32, h: 8 * 32 };
    const s = seat("a", 3, 4, "Lee");
    const [free] = layoutTags({ seats: [s], area });
    const obstacle: Rect = { x: free.left, y: free.top, w: free.width, h: TAG_H };
    const [moved] = layoutTags({ seats: [s], area, obstacles: [obstacle] });
    noOverlap([moved], [obstacle]);
  });

  it("impossible density still gives a truncated text tag for every seat", () => {
    // An area one row tall: every candidate clamps to y = 0, so tags can only overlap.
    const area = { w: 8 * 32, h: TAG_H };
    const seats = [0, 1, 2, 3].map((c) => seat(`s${c}`, c, 0, "Nguyễn Thị Ánh Dương"));
    const tags = layoutTags({ seats, area });
    expect(tags).toHaveLength(4);
    for (const t of tags) {
      expect(t.width).toBeGreaterThanOrEqual(TAG_MIN);
      expect(t.width).toBeLessThanOrEqual(tagWidth("Nguyễn Thị Ánh Dương").width);
      expect(t.truncated || t.width === tagWidth("Nguyễn Thị Ánh Dương").width).toBe(true);
      inside(t, area);
    }
    // The first seat has a free slot and keeps its full width; every forced tag is TAG_SHORT.
    for (const t of tags.slice(1)) expect(t.width).toBe(TAG_SHORT);
    expect(layoutTags({ seats, area })).toEqual(tags);
  });

  it("is deterministic and follows the input (reading) order", () => {
    const area = { w: 8 * 32, h: 8 * 32 };
    const seats = [seat("a", 2, 3, "Anh"), seat("b", 3, 3, "Binh"), seat("c", 4, 3, "Chi")];
    const one = layoutTags({ seats, area });
    expect(layoutTags({ seats, area })).toEqual(one);
    expect(one.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });
});

describe("openTagRect", () => {
  it("is centred on the desk and clamped inside the area", () => {
    const area = { w: 8 * 32, h: 6 * 32 };
    const box = (col: number, row: number) => ({ left: col * 32, top: row * 32, w: 32, h: 32 });
    const mid = openTagRect(box(3, 3), area, "Move here");
    expect(mid.h).toBe(TAG_H);
    expect(Math.abs(mid.x + mid.w / 2 - (3 * 32 + 16))).toBeLessThanOrEqual(1);
    expect(Math.abs(mid.y + mid.h / 2 - (3 * 32 + 16))).toBeLessThanOrEqual(1);
    const edge = openTagRect(box(0, 0), area, "Move here");
    expect(edge.x).toBe(0);
    expect(edge.y).toBeGreaterThanOrEqual(0);
  });
});

describe("BUG-015 regression", () => {
  const grid = (z: number) => {
    const seats = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) {
        seats.push({
          id: `r${r}c${c}`,
          // Desk rect (old contract) and the character anchor (new contract) on the same fixture.
          left: c * 64 * z,
          top: (32 + r * 64) * z,
          w: 64 * z,
          h: 32 * z,
          ax: (c * 64 + 32) * z,
          ay: (24 + r * 64) * z,
          text: `Nguyễn Thị Ánh Dương ${r}${c}`,
        });
      }
    }
    return seats;
  };
  it.each([1, 0.75])(
    "6x4 grid of adjacent 2-tile desks at %sx gives every seat a text tag above its character",
    (z) => {
      const seats = grid(z);
      const area = { w: 6 * 64 * z, h: 5 * 64 * z };
      const tags = layoutTags({ seats, area });
      expect(tags).toHaveLength(24);
      // A name-less dot is narrower than TAG_MIN.
      expect(tags.filter((t) => t.width < TAG_MIN).map((t) => t.id)).toEqual([]);
      tags.forEach((t, i) => {
        const s = seats[i];
        expect(t.width).toBeGreaterThanOrEqual(TAG_MIN);
        expect(t.left).toBeGreaterThanOrEqual(0);
        expect(t.left + t.width).toBeLessThanOrEqual(area.w);
        expect(t.top + TAG_H <= s.ay - GAP || t.top === 0).toBe(true);
        expect(t.left).toBeLessThanOrEqual(s.ax);
        expect(s.ax).toBeLessThanOrEqual(t.left + t.width);
      });
      if (z === 1) {
        for (let i = 0; i < tags.length; i++) {
          for (let j = i + 1; j < tags.length; j++) {
            const a = tags[i];
            const b = tags[j];
            const overlap =
              a.left < b.left + b.width &&
              b.left < a.left + a.width &&
              a.top < b.top + TAG_H &&
              b.top < a.top + TAG_H;
            expect(overlap).toBe(false);
          }
        }
      }
    },
  );
});

describe("layoutTags and the xì dách table (GAM-16)", () => {
  const area = { w: 400, h: 400 };
  const seat = { id: "a", ax: 200, ay: 200, text: "Lan" };
  const head = seat.ay - 2;
  const one = (o: { obstacles?: Rect[]; table?: Rect[] }) =>
    layoutTags({ seats: [seat], area, ...o })[0]!;
  /** Fills every row above the head but the lowest `gap` px of the lowest one. */
  const board = (gap: number): Rect => ({ x: 0, y: 0, w: 400, h: head - gap });

  it("goes below the head when the table's boxes fill every row above it", () => {
    expect(one({ table: [board(0)] }).top).toBeGreaterThanOrEqual(head);
  });

  it("keeps a tag above under an arena board or a Move here button that leaves it 1 px short", () => {
    expect(one({ obstacles: [board(TAG_H - 1)] }).top).toBe(head - TAG_H);
    const open = openTagRect(
      { left: 168, top: head - 2 * TAG_H - 4, w: 64, h: 32 },
      area,
      "Move here",
    );
    const wall = { x: 0, y: 0, w: 400, h: open.y };
    expect(open.y + open.h).toBe(head - TAG_H + 1);
    expect(one({ obstacles: [wall, { ...open, x: 0, w: 400 }] }).top).toBe(head - TAG_H);
    expect(one({ obstacles: [board(0)] }).top).toBeLessThan(head);
  });

  it("keeps a tag above when the table covers only a little of it", () => {
    expect(one({ table: [board(TAG_H - 1)] }).top).toBe(head - TAG_H);
  });

  it("leaves the slot of a later seat free below", () => {
    const later = { id: "b", ax: 200, ay: head + 2 * TAG_H + 2, text: "Minh" };
    const [a, b] = layoutTags({ seats: [seat, later], area, table: [board(0)] });
    expect(
      a!.top >= b!.top + TAG_H ||
        a!.top + TAG_H <= b!.top ||
        a!.left + a!.width <= b!.left ||
        b!.left + b!.width <= a!.left,
    ).toBe(true);
    expect(b!.top).toBe(later.ay - 2 - TAG_H);
  });
});
