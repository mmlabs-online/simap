import { describe, expect, it } from "vitest";
import { ROLL_MS, type KioskMoment } from "./kiosk-view";
import type { ResultDto } from "./types";
import { confettiParticles, phaseDelay, winnerEffects, winnerSeats } from "./winner-moment";

const seatIds = new Set(["s1", "s2", "s3"]);
const m = (displayName: string, seatId: string) => ({ displayName, seatId });
const res = (winners: string[] | null, prizePerTicket = 1234) => ({ winners, prizePerTicket });

describe("winnerSeats", () => {
  it("one present member with the name gets prizePerTicket", () => {
    expect(winnerSeats(res(["An"]), [m("An", "s1"), m("Bình", "s2")], seatIds)).toEqual({
      s1: { cookies: 1234 },
    });
  });
  it("a name listed twice (two tickets) gets twice the prize", () => {
    expect(winnerSeats(res(["An", "An"]), [m("An", "s1")], seatIds)).toEqual({
      s1: { cookies: 2468 },
    });
  });
  it("names hidden, prize 0, empty winners or a winner not in the room give nothing", () => {
    expect(winnerSeats(res(null), [m("An", "s1")], seatIds)).toEqual({});
    expect(winnerSeats(res(["An"], 0), [m("An", "s1")], seatIds)).toEqual({});
    expect(winnerSeats(res([]), [m("An", "s1")], seatIds)).toEqual({});
    expect(winnerSeats(res(["Lan"]), [m("An", "s1")], seatIds)).toEqual({});
  });
  it("two present members with the same name are both skipped; a unique winner beside them matches", () => {
    const members = [m("An", "s1"), m("An", "s2"), m("Bình", "s3")];
    expect(winnerSeats(res(["An"]), members, seatIds)).toEqual({});
    expect(winnerSeats(res(["An", "Bình"]), members, seatIds)).toEqual({ s3: { cookies: 1234 } });
  });
  it("the same name held by a present member and one not listed matches the present one", () => {
    expect(winnerSeats(res(["An"]), [m("An", "s1")], seatIds)).toEqual({ s1: { cookies: 1234 } });
  });
  it("is exact: case and surrounding spaces differ; NFD equals NFC", () => {
    expect(winnerSeats(res(["An"]), [m("an", "s1")], seatIds)).toEqual({});
    expect(winnerSeats(res(["An "]), [m("An", "s1")], seatIds)).toEqual({});
    expect(
      winnerSeats(res(["Bế".normalize("NFD")]), [m("Bế".normalize("NFC"), "s1")], seatIds),
    ).toEqual({ s1: { cookies: 1234 } });
  });
  it("members at seats outside seatIds are ignored", () => {
    expect(winnerSeats(res(["An"]), [m("An", "zz")], seatIds)).toEqual({});
  });
});

describe("confettiParticles", () => {
  it("is deterministic, bounded to 24 and empty for 0", () => {
    expect(confettiParticles("x", 20)).toEqual(confettiParticles("x", 20));
    expect(confettiParticles("x", 20)).not.toEqual(confettiParticles("y", 20));
    expect(confettiParticles("x", 100)).toHaveLength(24);
    expect(confettiParticles("x", 0)).toEqual([]);
  });
});

const moment = (winners: string[] | null): KioskMoment => ({
  t0: 1_000_000,
  result: { id: "d1", prizePerTicket: 1234, winners } as ResultDto,
});
const effects = (o: {
  phase: "roll" | "bubble" | null;
  reduced?: boolean;
  winners?: string[] | null;
}) =>
  winnerEffects({
    moment: moment(o.winners === undefined ? ["An"] : o.winners),
    phase: o.phase,
    reduced: o.reduced ?? false,
    members: [m("An", "s1")],
    seatIds,
    prize: (c) => `+${c.toLocaleString("en-US")} cookies!`,
  });

describe("winnerEffects", () => {
  it("roll phase, null phase and hidden names are empty", () => {
    const none = { bubbles: {}, confetti: {} };
    expect(effects({ phase: "roll" })).toEqual(none);
    expect(effects({ phase: null })).toEqual(none);
    expect(effects({ phase: "bubble", winners: null })).toEqual(none);
  });
  it("bubble phase gives the prize bubble and the confetti", () => {
    expect(effects({ phase: "bubble" })).toEqual({
      bubbles: { s1: { text: "+1,234 cookies!", image: false } },
      confetti: { s1: { drawId: "d1" } },
    });
  });
  it("reduced motion keeps the bubble and drops the confetti", () => {
    expect(effects({ phase: "bubble", reduced: true })).toEqual({
      bubbles: { s1: { text: "+1,234 cookies!", image: false } },
      confetti: {},
    });
  });
});

describe("phaseDelay", () => {
  it("is the time left to t0 + 4 s; 0 when reduced or past", () => {
    const mo = moment(null);
    expect(phaseDelay(mo, mo.t0 + 1000, false)).toBe(ROLL_MS - 1000);
    expect(phaseDelay(mo, mo.t0 + 1000, true)).toBe(0);
    expect(phaseDelay(mo, mo.t0 + ROLL_MS + 5, false)).toBe(0);
  });
});

describe("2-digit winners (D219, OQ-300)", () => {
  it("a result with twoDigitTicketCount > 0 and no jackpot winners gives no seats and no effects", () => {
    const withTwo = (winners: string[] | null) =>
      ({
        t0: 1_000_000,
        result: {
          id: "d1",
          prizePerTicket: 0,
          winningTicketCount: 0,
          twoDigitTicketCount: 8,
          twoDigitPrize: 100,
          matchRule: "any_order",
          winners,
        } as ResultDto,
      }) satisfies KioskMoment;
    for (const winners of [[], null]) {
      const mo = withTwo(winners);
      expect(winnerSeats(mo.result, [m("An", "s1")], seatIds)).toEqual({});
      expect(
        winnerEffects({
          moment: mo,
          phase: "bubble",
          reduced: false,
          members: [m("An", "s1")],
          seatIds,
          prize: (c) => `+${c} cookies!`,
        }),
      ).toEqual({ bubbles: {}, confetti: {} });
    }
  });
});
