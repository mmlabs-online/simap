import { describe, expect, it } from "vitest";
import { roundViewFor, type RoundRecord } from "./view";

const NOW = Date.UTC(2026, 11, 29);
const BANK = 987_654;
const record = (o: Partial<RoundRecord> = {}): RoundRecord => ({
  id: "r",
  roomId: "room",
  status: "betting",
  minBet: 1,
  maxBet: 50,
  bank: BANK,
  betTotal: 77,
  deadlineAt: NOW + 30_000,
  banker: { memberId: "b", name: "Banker" },
  hands: [
    { memberId: "p1", name: "One", seat: 1, bet: 33 },
    { memberId: "p2", name: "Two", seat: 2, bet: 44 },
  ],
  ...o,
});

const TOP = [
  "banker",
  "deadlineAt",
  "id",
  "maxBet",
  "minBet",
  "players",
  "roomId",
  "status",
  "you",
];
const BANKER = ["cardCount", "cards", "memberId", "name"];
const PLAYER = ["cardCount", "cards", "memberId", "name", "seat"];
const keys = (o: object) => Object.keys(o).sort();
const plus = (base: string[], ...more: string[]) => [...base, ...more].sort();

describe("roundViewFor", () => {
  it("the banker sees the bank and every bet", () => {
    const v = roundViewFor("b", record(), NOW);
    expect(v.you).toBe("banker");
    expect(keys(v)).toEqual(TOP);
    expect(keys(v.banker)).toEqual(plus(BANKER, "bank"));
    expect(v.banker.bank).toBe(BANK);
    for (const p of v.players) expect(keys(p)).toEqual(plus(PLAYER, "bet"));
    expect(v.players.map((p) => p.bet)).toEqual([33, 44]);
    expect([v.banker.cards, v.banker.cardCount]).toEqual([null, 0]);
    expect(v.deadlineAt).toBe(new Date(NOW + 30_000).toISOString());
  });

  it("a player sees only their own bet and no bank", () => {
    const v = roundViewFor("p2", record(), NOW);
    expect(v.you).toBe("player");
    expect(keys(v)).toEqual(TOP);
    expect(keys(v.banker)).toEqual(BANKER);
    expect(keys(v.players[0]!)).toEqual(PLAYER);
    expect(keys(v.players[1]!)).toEqual(plus(PLAYER, "bet"));
    expect(JSON.stringify(v)).not.toContain(String(BANK));
    expect(JSON.stringify(v)).not.toContain("33");
  });

  it("a spectator (any tier: Admins and Managers too) sees neither, only the highest bet that fits", () => {
    const v = roundViewFor("admin-or-manager", record(), NOW);
    expect(v.you).toBe("spectator");
    expect(keys(v)).toEqual(plus(TOP, "betCap"));
    expect(v.betCap).toBe(50);
    expect(keys(v.banker)).toEqual(BANKER);
    for (const p of v.players) expect(keys(p)).toEqual(PLAYER);
    const text = JSON.stringify(v);
    for (const secret of [BANK, 33, 44, 77]) expect(text).not.toContain(String(secret));
  });

  it("a grant account sees neither and has no betCap", () => {
    const v = roundViewFor(null, record(), NOW);
    expect(v.you).toBe("spectator");
    expect(keys(v)).toEqual(TOP);
    expect(keys(v.banker)).toEqual(BANKER);
    for (const p of v.players) expect(keys(p)).toEqual(PLAYER);
  });

  it("no betCap after the deadline or outside betting", () => {
    expect(roundViewFor("s", record({ deadlineAt: NOW }), NOW).betCap).toBeUndefined();
    for (const status of ["players", "banker", "finished", "cancelled"] as const) {
      expect("betCap" in roundViewFor("s", record({ status }), NOW)).toBe(false);
    }
    expect(roundViewFor("s", record({ deadlineAt: null }), NOW).deadlineAt).toBeNull();
  });
});
