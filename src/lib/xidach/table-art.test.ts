import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { masksFor } from "@/lib/sprites/depth";
import { XIDACH_CHAIRS } from "@/lib/sprites/xidach";
import { screenRect } from "@/lib/sprites/zoom";
import { SUIT_PATHS } from "./card-art";
import type { Card } from "./rules";
import type { XidachScene } from "./scene";
import {
  cardBoxes,
  cardOccluders,
  cardTable,
  paintTable,
  tablePlaces,
  XIDACH_ART,
  XIDACH_LARGE_ART,
  XIDACH_LARGE_BOXES,
  type TableCtx,
} from "./table-art";

const FIVE: Card[] = ["10H", "QC", "KD", "AS", "8D"];

function scene(players: number, cards: number, finished: boolean): XidachScene {
  const hand = () => ({
    name: "x",
    cardCount: cards,
    ...(finished && { cards: FIVE.slice(0, cards) }),
  });
  return {
    key: "k",
    roomId: "r",
    roundId: "r1",
    phase: finished ? "finished" : "players",
    you: "spectator",
    until: null,
    banker: hand(),
    players: Array.from({ length: players }, (_, i) => ({
      seat: i + 1,
      ...hand(),
      ...(finished && { result: (["win", "lose", "tie"] as const)[i % 3] }),
    })),
  };
}

function fakeContext() {
  const calls: unknown[][] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args]);
    };
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    lineCap: "",
    lineJoin: "",
    font: "",
    textAlign: "",
    textBaseline: "",
    save: record("save"),
    restore: record("restore"),
    translate: record("translate"),
    scale: record("scale"),
    beginPath: record("beginPath"),
    roundRect: record("roundRect"),
    arc: record("arc"),
    moveTo: record("moveTo"),
    lineTo: record("lineTo"),
    fillText: record("fillText"),
    stroke: record("stroke"),
    fill(path?: { d: string }) {
      calls.push(["fill", path?.d]);
    },
  };
  return { ctx: ctx as unknown as TableCtx, calls };
}

const texts = (calls: unknown[][]) => calls.filter((c) => c[0] === "fillText").map((c) => c[1]);
const suits = (calls: unknown[][]) =>
  calls.filter((c) => c[0] === "fill" && Object.values(SUIT_PATHS).includes(c[1] as string)).length;

describe("tablePlaces", () => {
  it.each([false, true])(
    "stays inside the sprite box, no two places overlap (reveal: %s)",
    (finished) => {
      for (let players = 1; players <= 6; players++) {
        for (let cards = 0; cards <= 5; cards++) {
          const places = tablePlaces(scene(players, cards, finished));
          expect(places.map((p) => p.seat)).toEqual([
            null,
            ...Array.from({ length: players }, (_, i) => i + 1),
          ]);
          for (const { box } of places) {
            expect(box.x).toBeGreaterThanOrEqual(XIDACH_ART.x);
            expect(box.y).toBeGreaterThanOrEqual(XIDACH_ART.y);
            expect(box.x + box.w).toBeLessThanOrEqual(XIDACH_ART.x + XIDACH_ART.w);
            expect(box.y + box.h).toBeLessThanOrEqual(XIDACH_ART.y + XIDACH_ART.h);
          }
          for (const [i, { box: a }] of places.entries()) {
            for (const { box: b } of places.slice(i + 1)) {
              const overlap =
                a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
              expect(overlap).toBe(false);
            }
          }
        }
      }
    },
  );
});

describe("paintTable", () => {
  beforeAll(() => {
    vi.stubGlobal(
      "Path2D",
      class {
        constructor(readonly d: string) {}
      },
    );
  });
  afterAll(() => vi.unstubAllGlobals());

  const paint = (s: XidachScene, detail = true) => {
    const { ctx, calls } = fakeContext();
    paintTable(ctx, tablePlaces(s), { detail, bankerMark: "B" });
    return calls;
  };

  it("before the end paints only backs, with the seat digits", () => {
    const calls = paint(scene(2, 3, false));
    expect(texts(calls)).toEqual(["B", "1", "2"]);
    // One centre diamond for each back.
    expect(suits(calls)).toBe(9);
  });

  it("at the end paints each face once", () => {
    const calls = paint(scene(1, 2, true));
    expect(texts(calls)).toEqual(["10", "Q", "B", "10", "Q", "1"]);
    expect(suits(calls)).toBe(4);
  });

  it("leaves digits and marks out below zoom 1", () => {
    const calls = paint(scene(3, 2, false), false);
    expect(texts(calls)).toEqual([]);
    expect(paint(scene(3, 2, true), false).some((c) => c[0] === "lineTo")).toBe(false);
  });

  it("tick, cross and equals differ in shape, not only in colour", () => {
    const lines = tablePlaces(scene(3, 2, true))
      .filter((p) => p.mark)
      .map((p) => {
        const { ctx, calls } = fakeContext();
        paintTable(ctx, [{ ...p, cards: [] }], { detail: true, bankerMark: "B" });
        const { x, y, r } = p.mark!;
        // The strokes, seen from the middle of the mark.
        return calls
          .filter((c) => c[0] === "moveTo" || c[0] === "lineTo")
          .map(([name, a, b]) => [
            name,
            (((a as number) - x) / r).toFixed(2),
            (((b as number) - y) / r).toFixed(2),
          ])
          .join();
      });
    expect(new Set(lines).size).toBe(3);
  });
});

describe("cardOccluders", () => {
  const table = { x: 64, y: 96, w: 96, h: 64 };
  const occluders = cardOccluders(scene(6, 5, true), table);

  it("cuts a character behind the table, the banker's row too, and none in front", () => {
    expect(occluders).toHaveLength(7);
    const body = { x: 90, y: 70, w: 32, h: 48 };
    expect(masksFor(occluders, 3 * 32, body).length).toBeGreaterThan(0);
    expect(masksFor(occluders, table.y + table.h, body)).toEqual([]);
    expect(masksFor(occluders, 6 * 32, body)).toEqual([]);
  });
});

describe("cardTable (SIM-302)", () => {
  const old = { x: 64, y: 96, w: 96, h: 64 };
  const large = { x: 64, y: 96, w: 224, h: 160 };

  it("the old table is its own card area, at today's depth line", () => {
    expect(cardTable(old)).toEqual({ area: old, line: 160 });
  });

  it("the large set is its own area, with the depth line of its table top", () => {
    expect(cardTable(large)).toEqual({ area: large, line: large.y + 128, large: true });
  });

  it("has one box to keep tags off for the old table and seven for the set", () => {
    expect(cardBoxes(old)).toEqual([{ x: 64, y: 80, w: 96, h: 80 }]);
    expect(cardBoxes(large)).toHaveLength(7);
    expect(cardBoxes(large)[0]).toEqual({ x: large.x + 89, y: large.y + 38, w: 46, h: 19.6 });
  });
});

describe("seven places on the 7 x 5 set (SIM-302.1)", () => {
  type B = { x: number; y: number; w: number; h: number };
  const overlap = (a: B, b: B) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const top = { x: 32, y: 32, w: 160, h: 96 };
  const inside = (a: B, outer: B) =>
    a.x >= outer.x - 1e-9 &&
    a.y >= outer.y - 1e-9 &&
    a.x + a.w <= outer.x + outer.w + 1e-9 &&
    a.y + a.h <= outer.y + outer.h + 1e-9;

  it("the boxes do not overlap, lie inside the top and in front of their chair", () => {
    for (const [i, a] of XIDACH_LARGE_BOXES.entries()) {
      expect(inside(a, top), `${i}`).toBe(true);
      for (const b of XIDACH_LARGE_BOXES.slice(i + 1)) expect(overlap(a, b)).toBe(false);
      // The nearest chair to each box is its own.
      const distance = (c: (typeof XIDACH_CHAIRS)[number]) =>
        Math.hypot(a.x + a.w / 2 - (c.x + 0.5) * 32, a.y + a.h / 2 - (c.y + 0.5) * 32);
      const nearest = [...XIDACH_CHAIRS].sort((p, q) => distance(p) - distance(q))[0];
      expect(nearest, `${i}`).toBe(XIDACH_CHAIRS[i]);
    }
  });

  it.each([false, true])(
    "seven hands of up to five cards stay in their boxes (reveal: %s)",
    (finished) => {
      for (let players = 1; players <= 6; players++) {
        for (let cards = 0; cards <= 5; cards++) {
          const places = tablePlaces(scene(players, cards, finished), true);
          for (const p of places) {
            expect(inside(p.box, XIDACH_LARGE_BOXES[p.seat ?? 0]!), `${p.seat} ${cards}`).toBe(
              true,
            );
            expect(inside(p.box, XIDACH_LARGE_ART)).toBe(true);
          }
        }
      }
    },
  );

  it("a hand is at its seat's place, also when the seats before it are empty", () => {
    const s = scene(2, 2, false);
    s.players = [{ ...s.players[0]!, seat: 4 }];
    const [, player] = tablePlaces(s, true);
    expect(inside(player!.box, XIDACH_LARGE_BOXES[4]!)).toBe(true);
  });

  it("no box meets another on screen after rounding, at any zoom", () => {
    const bounds = { x: -3, y: -16, w: 640, h: 480 };
    for (let tenths = 1; tenths <= 40; tenths++) {
      const rects = cardBoxes({ x: 64, y: 96, w: 224, h: 160 }).map((b) => {
        const r = screenRect(b, bounds, tenths / 10);
        return { x: r.left, y: r.top, w: r.width, h: r.height };
      });
      for (const [i, a] of rects.entries()) {
        for (const b of rects.slice(i + 1)) expect(overlap(a, b), `${tenths}`).toBe(false);
      }
    }
  });

  it("cuts a character behind the table top at the cards, and none in front of it", () => {
    const large = { x: 64, y: 96, w: 224, h: 160 };
    const occluders = cardOccluders(scene(6, 5, true), large);
    expect(occluders).toHaveLength(7);
    const body = { x: large.x, y: large.y, w: 224, h: 160 };
    expect(masksFor(occluders, large.y + 96, body)).toHaveLength(7);
    expect(masksFor(occluders, large.y + 160, body)).toEqual([]);
  });
});
