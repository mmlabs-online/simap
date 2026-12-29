import { describe, expect, it } from "vitest";
import type { Card } from "@/lib/xidach/rules";
import {
  actionsFor,
  autoOpen,
  chipRound,
  followMine,
  moneyOf,
  opening,
  playedByServer,
  turnOf,
} from "@/lib/xidach/sheet";
import type { RoundView } from "@/lib/xidach/view";
import * as fx from "./xidach-fixtures";

describe("turnOf", () => {
  it.each([
    ["players", false, "player", "act"],
    ["players", true, "player", "stood"],
    ["players", false, "banker", "banker_later"],
    ["banker", true, "player", "banker_drawing"],
    ["banker", false, "banker", "act"],
    ["finished", false, "player", null],
  ] as const)("%s, stood %s, %s: %s", (status, ended, you, turn) => {
    const viewer = you === "banker" ? fx.LAN.memberId : fx.MINH.memberId;
    expect(turnOf(fx.viewFixture(viewer, fx.dealtFixture({ status, ended })))).toBe(turn);
  });
});

describe("actionsFor", () => {
  it.each([
    ["15", ["9S", "6H"], true, false, "under_16"],
    ["16", ["9S", "7H"], true, true, null],
    ["21 in three", ["9S", "7H", "5D"], true, true, null],
    ["22", ["9S", "7H", "6D"], false, true, "quac"],
    ["five cards", ["2S", "3H", "4D", "5C", "AS"], false, true, "five_cards"],
    ["five cards over", ["9S", "7H", "4D", "5C", "AS"], false, true, "quac"],
    ["xi dach", ["AS", "KH"], false, true, "xi_dach"],
    ["xi bang", ["AS", "AH"], false, true, "xi_bang"],
    ["a soft ace", ["AS", "5H"], true, true, null],
    ["a soft ace too low", ["AS", "2H", "2D"], true, false, "under_16"],
  ] as const)("%s", (_, cards, draw, stand, reason) => {
    expect(actionsFor(cards)).toEqual({ draw, stand, reason });
  });
});

describe("opening by itself", () => {
  const round = (o: Parameters<typeof fx.dealtFixture>[0], viewer = fx.MINH.memberId) =>
    fx.viewFixture(viewer, fx.dealtFixture(o));
  const take = (done: Set<string>, r: RoundView | null) => {
    const key = autoOpen(r, done);
    if (key) done.add(key);
    return key && key.split(":")[1];
  };

  it("uses each moment once: the deal, the banker's turn and the result", () => {
    const done = new Set<string>();
    expect(take(done, fx.viewFixture(fx.MINH.memberId, fx.recordFixture()))).toBeNull();
    expect(take(done, round({ status: "players" }))).toBe("dealt");
    expect(take(done, round({ status: "players" }))).toBeNull();
    expect(take(done, round({ status: "banker" }))).toBeNull();
    expect(take(done, round({ status: "finished" }))).toBe("result");
    expect(take(done, round({ status: "finished" }))).toBeNull();

    const banker = new Set<string>();
    expect(take(banker, round({ status: "players" }, fx.LAN.memberId))).toBe("dealt");
    expect(take(banker, round({ status: "banker" }, fx.LAN.memberId))).toBe("turn");
  });

  it("opens at the first read in play, in the reveal and on the banker's turn", () => {
    expect(take(new Set(), round({ status: "banker" }))).toBe("dealt");
    expect(take(new Set(), round({ status: "banker" }, fx.LAN.memberId))).toBe("turn");
    expect(take(new Set(), round({ status: "finished" }))).toBe("result");
  });

  it("does not open from only `last`, but does for a reveal the page missed", () => {
    const live = { serverNow: fx.FIXTURE_NOW, round: round({}) };
    const last = round({ status: "finished" });
    const mine = { serverNow: "2026-12-29T03:05:00.000Z", round: null, last };
    expect(followMine(null, mine)).toBeNull();
    const followed = followMine(live, mine);
    expect(take(new Set([`${fx.FIXTURE_ROUND_ID}:dealt`]), followed!.round)).toBe("result");
  });

  it("keeps the chip for a result until it is closed", () => {
    const done = round({ status: "finished" });
    expect(chipRound(done, new Set())).toBe(done);
    expect(chipRound(done, new Set([done.id]))).toBeNull();
    expect(chipRound(round({}), new Set([done.id]))).not.toBeNull();
    expect(chipRound(null, new Set())).toBeNull();
  });
});

describe("moneyOf", () => {
  const money = (mine: Card[], banker: Card[], viewer = fx.MINH.memberId) =>
    moneyOf(fx.viewFixture(viewer, fx.dealtFixture({ status: "finished", mine, banker })));

  it.each([
    ["win", ["10S", "KH"], ["10C", "8D"], { net: 10, returned: 30 }],
    ["win twice", ["AS", "KH"], ["10C", "8D"], { net: 20, returned: 40 }],
    ["lose", ["9S", "7H"], ["10C", "8D"], { net: -10, returned: 10 }],
    ["lose twice", ["9S", "7H"], ["AD", "KC"], { net: -20, returned: 0 }],
    ["tie", ["10S", "8H"], ["10C", "8D"], { net: 0, returned: 20 }],
  ] as const)("player: %s", (_, mine, banker, expected) => {
    expect(money([...mine], [...banker])).toEqual(expected);
  });

  it("banker: up, down and even, with the bank returned", () => {
    const lan = fx.LAN.memberId;
    expect(money(["9S", "7H"], ["10C", "8D"], lan)).toEqual({ net: 10, returned: 210 });
    expect(money(["10S", "KH"], ["10C", "8D"], lan)).toEqual({ net: -10, returned: 190 });
    expect(money(["10S", "8H"], ["10C", "8D"], lan)).toEqual({ net: 0, returned: 200 });
  });

  it("nothing for a running round", () => {
    expect(moneyOf(fx.viewFixture(fx.MINH.memberId, fx.dealtFixture()))).toBeNull();
  });
});

describe("playedByServer", () => {
  const read = (o: Parameters<typeof fx.dealtFixture>[0], serverNow = fx.FIXTURE_NOW) => ({
    serverNow,
    round: fx.viewFixture(fx.MINH.memberId, fx.dealtFixture(o)),
  });
  const after = "2026-12-29T03:00:33.000Z";
  const before = read({ mine: ["2S", "3H"] });
  const more: Card[] = ["2S", "3H", "4D"];

  it("is true when cards came after the time had ended", () => {
    expect(playedByServer(before, read({ status: "banker", mine: more }, after))).toBe(true);
    expect(playedByServer(before, read({ status: "finished", mine: more }, after))).toBe(true);
  });

  it("is false for an own stand before the end, without new cards, or while the hand plays", () => {
    expect(playedByServer(before, read({ ended: true, mine: more }))).toBe(false);
    expect(playedByServer(before, read({ status: "banker", mine: ["2S", "3H"] }, after))).toBe(
      false,
    );
    expect(playedByServer(before, read({ mine: more }, after))).toBe(false);
    expect(playedByServer(null, read({ status: "banker", mine: more }, after))).toBe(false);
  });
});

describe("opening", () => {
  const round = fx.viewFixture(fx.MINH.memberId, fx.dealtFixture());

  it("tells of the moment when a dialog, a field or a form for another room is in the way", () => {
    expect(opening(null, round, false)).toBe("open");
    expect(opening(null, round, true)).toBe("tell");
    expect(opening({ kind: "open", roomId: "another" }, round, true)).toBe("tell");
    expect(opening({ kind: "open", roomId: round.roomId }, round, true)).toBe("none");
    expect(opening({ kind: "round", roundId: round.id }, round, true)).toBe("none");
  });
});
