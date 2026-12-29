import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { masksFor } from "@/lib/sprites/depth";
import { SUIT_PATHS } from "./card-art";
import type { Card } from "./rules";
import type { XidachScene } from "./scene";
import {
  cardOccluders,
  cardTable,
  paintTable,
  tablePlaces,
  XIDACH_ART,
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
  /** Columns 1 to 5 and rows 1 to 3 of the set. */
  const top = { x: large.x + 32, y: large.y + 32, w: 160, h: 96 };

  it("the old table is its own card area, at today's depth line", () => {
    expect(cardTable(old)).toEqual({ area: old, line: 160 });
  });

  it("on the large set the old area lies in the middle of the top, at the set's bottom edge", () => {
    expect(cardTable(large)).toEqual({ area: { x: 128, y: 144, w: 96, h: 64 }, line: 256 });
  });

  it("every card box of a full round lies inside the table top, and is not behind the set's own picture", () => {
    for (const finished of [false, true]) {
      const occluders = cardOccluders(scene(6, 5, finished), large);
      expect(occluders).toHaveLength(7);
      for (const o of occluders) {
        expect(o.baseY).toBe(large.y + large.h);
        const b = o.op as { x: number; y: number; w: number; h: number };
        expect(b.x).toBeGreaterThanOrEqual(top.x);
        expect(b.y).toBeGreaterThanOrEqual(top.y);
        expect(b.x + b.w).toBeLessThanOrEqual(top.x + top.w);
        expect(b.y + b.h).toBeLessThanOrEqual(top.y + top.h);
      }
      // The set's sprite has its depth line at its bottom edge: it masks nothing above itself.
      expect(masksFor(occluders, large.y + large.h, large)).toEqual([]);
    }
  });
});
