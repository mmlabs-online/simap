import { describe, expect, it } from "vitest";
import {
  carryAfter,
  drawJackpot,
  openingCarry,
  settleChain,
  splitJackpot,
  type DueDraw,
} from "./jackpot";
import { JACKPOT_CEILING } from "./types";

describe("jackpot", () => {
  it("drawJackpot: carry + seed + revenue; capped (revenue above the ceiling dropped)", () => {
    expect(drawJackpot({ carryIn: 100, seedAdded: 1000, revenue: 30 })).toBe(1130);
    expect(drawJackpot({ carryIn: 99_999_990, seedAdded: 0, revenue: 20 })).toBe(JACKPOT_CEILING);
  });

  it("splitJackpot: floor shares and remainder", () => {
    expect(splitJackpot(500, 1)).toEqual({ prizePerTicket: 500, remainder: 0 });
    expect(splitJackpot(1001, 2)).toEqual({ prizePerTicket: 500, remainder: 1 });
    expect(splitJackpot(1000, 3)).toEqual({ prizePerTicket: 333, remainder: 1 });
    expect(splitJackpot(777, 0)).toEqual({ prizePerTicket: 0, remainder: 777 });
  });

  it("carryAfter: win resets to the seed; seed + remainder capped; no win rolls over", () => {
    expect(carryAfter({ remainder: 1, won: true }, 1000)).toEqual({ carryIn: 1, seedAdded: 1000 });
    expect(carryAfter({ remainder: 99_999_500, won: true }, 1000)).toEqual({
      carryIn: 99_999_500,
      seedAdded: 499,
    });
    expect(carryAfter({ remainder: 5000, won: false }, 1000)).toEqual({
      carryIn: 5000,
      seedAdded: 0,
    });
  });

  it("openingCarry: first enable and after a win seed; re-enable after no win does not; capped", () => {
    expect(openingCarry({ carried: 0, last: "none" }, 1000)).toEqual({
      carryIn: 0,
      seedAdded: 1000,
    });
    expect(openingCarry({ carried: 7, last: "won" }, 1000)).toEqual({
      carryIn: 7,
      seedAdded: 1000,
    });
    expect(openingCarry({ carried: 700, last: "not_won" }, 1000)).toEqual({
      carryIn: 700,
      seedAdded: 0,
    });
    expect(openingCarry({ carried: JACKPOT_CEILING, last: "none" }, 1000)).toEqual({
      carryIn: JACKPOT_CEILING,
      seedAdded: 0,
    });
  });
});

describe("settleChain", () => {
  const due = (o: Partial<DueDraw> & { id: string }): DueDraw => ({
    carryIn: 0,
    seedAdded: 0,
    revenue: 0,
    winners: 0,
    ...o,
  });

  it("one draw", () => {
    const r = settleChain(
      [due({ id: "a", carryIn: 5, seedAdded: 1000, revenue: 20, winners: 2 })],
      1000,
    );
    expect(r.draws[0]).toMatchObject({ jackpot: 1025, prizePerTicket: 512, remainder: 1 });
    expect(r.next).toEqual({ carryIn: 1, seedAdded: 1000 });
    expect(r.carried).toBe(1);
  });

  it("the second draw takes carry and seed from the first (its provisional values are ignored)", () => {
    const r = settleChain(
      [
        due({ id: "a", carryIn: 0, seedAdded: 1000, revenue: 10 }),
        due({ id: "b", carryIn: 999, seedAdded: 999, revenue: 20, winners: 1 }),
      ],
      1000,
    );
    expect(r.draws[0]).toMatchObject({ jackpot: 1010, remainder: 1010 });
    expect(r.draws[1]).toMatchObject({
      carryIn: 1010,
      seedAdded: 0,
      jackpot: 1030,
      prizePerTicket: 1030,
    });
    expect(r.next).toEqual({ carryIn: 0, seedAdded: 1000 });
  });

  it("two empty draws collapse with the jackpot unchanged; win then no-win", () => {
    const e = settleChain([due({ id: "a", carryIn: 300 }), due({ id: "b" })], 1000);
    expect(e.draws.map((d) => d.jackpot)).toEqual([300, 300]);
    expect(e.next).toEqual({ carryIn: 300, seedAdded: 0 });
    const w = settleChain(
      [due({ id: "a", revenue: 10, winners: 1 }), due({ id: "b", revenue: 4 })],
      1000,
    );
    expect(w.draws[1]).toMatchObject({
      carryIn: 0,
      seedAdded: 1000,
      jackpot: 1004,
      remainder: 1004,
    });
    expect(w.carried).toBe(1004);
  });

  it("ceiling inside a chain", () => {
    const r = settleChain(
      [due({ id: "a", carryIn: JACKPOT_CEILING - 5, revenue: 100 }), due({ id: "b", revenue: 50 })],
      1000,
    );
    expect(r.draws.map((d) => d.jackpot)).toEqual([JACKPOT_CEILING, JACKPOT_CEILING]);
  });
});
