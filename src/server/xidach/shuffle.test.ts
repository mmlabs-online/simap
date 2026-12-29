import { randomInt } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newDeck } from "@/lib/xidach/rules";
import { shuffledDeck } from "./shuffle";

vi.mock("node:crypto", async (original) => {
  const real = await original<typeof import("node:crypto")>();
  return { ...real, randomInt: vi.fn(real.randomInt) };
});

afterEach(() => vi.mocked(randomInt).mockClear());

describe("shuffledDeck", () => {
  it("is the 52 cards, each once", () => {
    expect([...shuffledDeck()].sort()).toEqual([...newDeck()].sort());
  });

  it("takes every choice from the cryptographic generator, over the cards not yet placed", () => {
    shuffledDeck();
    const bounds = vi.mocked(randomInt).mock.calls.map((c) => [c[0], c[1]]);
    expect(bounds).toEqual(Array.from({ length: 51 }, (_, i) => [0, 52 - i]));
  });

  it("two decks differ", () => {
    expect(shuffledDeck()).not.toEqual(shuffledDeck());
  });

  it("takes no argument, so no caller can pick the deck", () => {
    expect(shuffledDeck).toHaveLength(0);
  });
});
