import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  CARD_BACK,
  CARD_COLOURS,
  CARD_H,
  CARD_MAP_W,
  CARD_STEP,
  CARD_W,
  SUIT_PATHS,
  cardFace,
  paintCard,
  type CardVariant,
} from "./card-art";
import { SUITS, newDeck } from "./rules";

const VARIANTS: CardVariant[] = ["full", "mini"];

/** A canvas context that records what is drawn. */
function fakeContext() {
  const calls: unknown[][] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args]);
    };
  const ctx = {
    fillStyle: "" as unknown,
    strokeStyle: "" as unknown,
    lineWidth: 0,
    font: "",
    textAlign: "",
    textBaseline: "",
    save: record("save"),
    restore: record("restore"),
    translate: record("translate"),
    scale: record("scale"),
    beginPath: record("beginPath"),
    roundRect: record("roundRect"),
    stroke: record("stroke"),
    fillText(...args: unknown[]) {
      calls.push(["fillText", this.fillStyle, ...args]);
    },
    fill(path?: unknown) {
      calls.push(["fill", this.fillStyle, (path as { d: string } | undefined)?.d]);
    },
  };
  return { ctx, calls };
}

describe("card art", () => {
  beforeAll(() => {
    vi.stubGlobal(
      "Path2D",
      class {
        constructor(readonly d: string) {}
      },
    );
  });
  afterAll(() => vi.unstubAllGlobals());

  it("every card is a different face: its rank and its suit, red for hearts and diamonds", () => {
    for (const variant of VARIANTS) {
      const faces = newDeck().map((card) => cardFace(card, variant));
      expect(new Set(faces.map((f) => `${f.rank.text}${f.suit}`)).size).toBe(52);
      for (const f of faces) {
        expect(f.ink).toBe(
          f.suit === "H" || f.suit === "D" ? CARD_COLOURS.red : CARD_COLOURS.black,
        );
        for (const m of f.marks) {
          expect(m.x - m.size / 2).toBeGreaterThanOrEqual(0);
          expect(m.x + m.size / 2).toBeLessThanOrEqual(CARD_W);
          expect(m.y + m.size / 2).toBeLessThanOrEqual(CARD_H);
        }
      }
    }
  });

  it("suits differ by shape and are path data", () => {
    expect(new Set(SUITS.map((s) => SUIT_PATHS[s])).size).toBe(4);
    for (const suit of SUITS) expect(SUIT_PATHS[suit]).toMatch(/^M[0-9A-Za-z .-]+Z$/);
    expect(CARD_BACK.lattice).not.toContain("NaN");
  });

  it("every line of the back's lattice is at 45 degrees", () => {
    const lines = [...CARD_BACK.lattice.matchAll(/M(\d+) (\d+)L(\d+) (\d+)/g)];
    expect(lines.length).toBeGreaterThan(0);
    for (const [line, x1, y1, x2, y2] of lines) {
      expect(Math.abs(Number(x2) - Number(x1)), line).toBe(Math.abs(Number(y2) - Number(y1)));
    }
  });

  it('only "10" is squeezed, to the room of one letter', () => {
    for (const variant of VARIANTS) {
      expect(cardFace("10S", variant).rank.maxWidth).toBeGreaterThan(0);
      expect(cardFace("KS", variant).rank.maxWidth).toBeUndefined();
    }
  });

  it("the map face stays in the strip that the next card of a fanned hand leaves uncovered", () => {
    const visible = (CARD_STEP / CARD_MAP_W) * CARD_W;
    for (const card of newDeck()) {
      const { rank, marks } = cardFace(card, "mini");
      for (const m of marks) expect(m.x + m.size / 2).toBeLessThanOrEqual(visible);
      if (rank.maxWidth) expect(rank.x + rank.maxWidth / 2).toBeLessThanOrEqual(visible);
    }
  });

  it("paintCard: placed and scaled to the width, rank in the suit colour, then the suit path", () => {
    const { ctx, calls } = fakeContext();
    paintCard(ctx, "10H", 10, 20, 100);
    expect(calls).toContainEqual(["translate", 10, 20]);
    expect(calls).toContainEqual(["scale", 2, 2]);
    expect(calls).toContainEqual(["fillText", CARD_COLOURS.red, "10", 15, 33, 25]);
    expect(calls).toContainEqual(["fill", CARD_COLOURS.red, SUIT_PATHS.H]);
    expect(calls.filter((c) => c[0] === "save")).toHaveLength(
      calls.filter((c) => c[0] === "restore").length,
    );
  });

  it("paintCard: null paints the back, with no rank", () => {
    const { ctx, calls } = fakeContext();
    paintCard(ctx, null, 0, 0, 50);
    expect(calls.some((c) => c[0] === "fillText")).toBe(false);
    expect(calls).toContainEqual(["fill", CARD_COLOURS.back, undefined]);
    expect(calls).toContainEqual(["fill", CARD_COLOURS.backLine, SUIT_PATHS.D]);
  });
});
