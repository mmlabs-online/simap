import { describe, expect, it } from "vitest";
import { feltTone, isLastSeconds, outcomeOf } from "./look";
import { settle, type Card } from "./rules";
import { roundViewFor, type RoundRecord, type RoundView } from "./view";

type Fixture = {
  status?: "betting" | "players" | "banker" | "finished";
  mine?: Card[];
  ended?: boolean;
};

/** Lan's round with Minh in seat 1, as `viewer` is sent it. */
function view(viewer: "m-lan" | "m-minh", o: Fixture = {}): RoundView {
  const status = o.status ?? "players";
  const finished = status === "finished";
  const banker: Card[] = ["10C", "8D"];
  const mine: Card[] = o.mine ?? ["AS", "7H"];
  const s = finished ? settle(mine, banker, 10) : null;
  const record: RoundRecord = {
    id: "r1",
    roomId: "room",
    status,
    minBet: 5,
    maxBet: 20,
    bank: 200,
    betTotal: 10,
    deadlineAt: finished ? null : 30_000,
    endedAt: finished ? 0 : null,
    banker: { memberId: "m-lan", name: "Lan", cardCount: 2, cards: banker },
    hands: [
      {
        memberId: "m-minh",
        name: "Minh",
        cardCount: mine.length,
        cards: mine,
        seat: 1,
        bet: 10,
        ended: finished || status === "banker" || o.ended === true,
        result: s?.result ?? null,
        amount: s?.delta ?? null,
      },
    ],
  };
  return roundViewFor(viewer, record, 0);
}
const minh = (o?: Fixture) => view("m-minh", o);
const lan = (o?: Fixture) => view("m-lan", o);
const done = (mine: Card[]): Fixture => ({ status: "finished", mine });
const win = done(["10S", "KH"]);
const lose = done(["9S", "7H"]);
const tie = done(["10S", "8H"]);

describe("outcomeOf", () => {
  it("of a player", () => {
    expect([win, lose, tie].map((o) => outcomeOf(minh(o)))).toEqual(["win", "lose", "tie"]);
  });

  it("of the banker, by their net", () => {
    expect([lose, win, tie].map((o) => outcomeOf(lan(o)))).toEqual(["win", "lose", "even"]);
  });

  it("is null while running, and without an amount", () => {
    expect(outcomeOf(minh())).toBeNull();
    const view = lan(win);
    expect(outcomeOf({ ...view, banker: { ...view.banker, amount: undefined } })).toBeNull();
  });
});

describe("feltTone", () => {
  it("is green while betting and on the viewer's turn, else dimmed", () => {
    expect(feltTone(lan({ status: "betting" }))).toBe("table");
    expect(feltTone(minh())).toBe("table");
    expect(feltTone(lan({ status: "banker" }))).toBe("table");
    expect(feltTone(minh({ ended: true }))).toBe("idle");
    expect(feltTone(lan())).toBe("idle");
    expect(feltTone(minh({ status: "banker" }))).toBe("idle");
  });

  it("follows the result of a finished round", () => {
    expect([win, lose, tie].map((o) => feltTone(minh(o)))).toEqual(["table", "lost", "tie"]);
    expect(feltTone(lan(tie))).toBe("tie");
    const view = lan(win);
    expect(feltTone({ ...view, banker: { ...view.banker, amount: undefined } })).toBe("idle");
  });
});

describe("isLastSeconds", () => {
  it("is the last 10 s of the viewer's turn", () => {
    expect([11, 10, 1, 0, null].map((s) => isLastSeconds(minh(), s))).toEqual([
      false,
      true,
      true,
      true,
      false,
    ]);
  });

  it("is never when the viewer does not act", () => {
    for (const round of [
      minh({ ended: true }),
      lan(),
      minh({ status: "banker" }),
      lan({ status: "betting" }),
    ]) {
      expect(isLastSeconds(round, 5)).toBe(false);
    }
  });
});
