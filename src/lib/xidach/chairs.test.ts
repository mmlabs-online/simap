import { describe, expect, it } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import { walkGrid } from "@/lib/sprites/walk-path";
import { XIDACH_LARGE_KEY, XIDACH_TABLE_KEY } from "@/lib/sprites/xidach";
import { chairClick, chairTile, lostChair, ownChairIndex } from "./chairs";
import { roundViewFor, type RoundRecord } from "./view";

const now = Date.parse("2026-12-29T03:00:00.000Z");
const person = (memberId: string) => ({ memberId, name: memberId, cardCount: 0, cards: null });
/** A round of "bank" with the players "p1" and "p2" on seats 2 and 5. */
const record = (over: Partial<RoundRecord> = {}): RoundRecord => ({
  id: "r",
  roomId: "room",
  status: "betting",
  minBet: 1,
  maxBet: 10,
  bank: 60,
  betTotal: 10,
  deadlineAt: now + 45_000,
  endedAt: null,
  banker: person("bank"),
  hands: [2, 5].map((seat, i) => ({
    ...person(`p${i + 1}`),
    seat,
    bet: 5,
    ended: null,
    result: null,
    amount: null,
  })),
  ...over,
});
const view = (id: string, r = record()) => roundViewFor(id, r, now);
const table = { key: XIDACH_LARGE_KEY, tileX: 2, tileY: 1 };
const grid = walkGrid(
  {
    w: 11,
    h: 8,
    floors: [],
    seats: [],
    fixtures: [{ id: "s", sprite: XIDACH_LARGE_KEY, x: 2, y: 1, rotation: 0 }],
  },
  registrySpecs,
);

describe("ownChairIndex (GAM-16)", () => {
  it("banker 0, a player their own seat number, a spectator none", () => {
    expect(ownChairIndex(view("bank"), now)).toBe(0);
    expect(ownChairIndex(view("p1"), now)).toBe(2);
    expect(ownChairIndex(view("p2"), now)).toBe(5);
    expect(ownChairIndex(view("someone"), now)).toBeNull();
  });

  it("a cancelled round has none", () => {
    const r = record({ status: "cancelled", deadlineAt: null });
    expect(ownChairIndex(view("bank", r), now)).toBeNull();
  });

  it("a finished round keeps the chair until its reveal ends, by the server's time", () => {
    const round = view("bank", record({ status: "finished", deadlineAt: null, endedAt: now }));
    const end = Date.parse(round.deadlineAt!);
    expect(ownChairIndex(round, end - 1)).toBe(0);
    expect(ownChairIndex(round, end)).toBeNull();
  });
});

describe("chairTile", () => {
  it("is the chair of the large set; none for the old table or no table", () => {
    expect(chairTile(table, 0)).toEqual({ x: 5, y: 1 });
    expect(chairTile(table, 6)).toEqual({ x: 6, y: 5 });
    expect(chairTile({ ...table, key: XIDACH_TABLE_KEY }, 0)).toBeNull();
    expect(chairTile(null, 0)).toBeNull();
  });
});

describe("chairClick (GAM-16 *Not playing*)", () => {
  const own = chairTile(table, 1)!;
  const other = chairTile(table, 2)!;
  const click = (tile: typeof own, ownChair: typeof own | null, on: typeof own | null = null) =>
    chairClick({ sitSpots: grid.sitSpots, tile, ownChair, on });

  it("own chair is the way back; another's moves nobody, with or without an own one", () => {
    expect(click(own, own)).toBe("own");
    expect(click(other, own)).toBe("others");
    expect(click(other, null)).toBe("others");
  });

  it("the own chair is the way back also while the character is on it, to send a lost write", () => {
    expect(click(own, own, own)).toBe("own");
  });

  it("the chair one is on, and open floor of the set, are ordinary tiles", () => {
    expect(click(other, null, other)).toBeNull();
    expect(click({ x: 2, y: 1 }, own)).toBeNull();
  });
});

describe("lostChair (a displaced sitter)", () => {
  const chair = chairTile(table, 1)!;
  const ack = { kind: "move" as const, ...chair, sit: true };
  const home = { kind: "reset" as const };
  const holder = { memberId: "new", ...chair, sit: true };
  const run = (over: Partial<Parameters<typeof lostChair>[0]> = {}) =>
    lostChair({ table, ack, entry: home, positions: [holder], ownMemberId: "me", ...over });

  it("another member on the chair this tab sat on: true, sent home or beside it", () => {
    expect(run()).toBe(true);
    expect(run({ entry: { kind: "move", x: chair.x - 1, y: chair.y, sit: false } })).toBe(true);
  });

  it("the adopted entry still on that chair: false", () => {
    expect(run({ entry: ack })).toBe(false);
  });

  it("a walk from another tab leaves the chair empty: false", () => {
    expect(run({ positions: [] })).toBe(false);
    expect(run({ positions: [{ ...holder, memberId: "me" }] })).toBe(false);
  });

  it("this tab was not on a chair: false", () => {
    expect(run({ ack: null })).toBe(false);
    expect(run({ ack: { ...ack, x: 0 }, positions: [{ ...holder, x: 0 }] })).toBe(false);
  });
});
