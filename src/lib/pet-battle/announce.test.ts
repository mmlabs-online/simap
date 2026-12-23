import { describe, expect, it } from "vitest";
import { dueAnnouncements } from "./announce";
import { phaseAt } from "./phase";
import type { Side } from "./rules";
import type { BattleView, FighterBattle, PastRound } from "./view";

const T = "2026-12-23T03:00:00.000Z";
const at = (s: number) => new Date(Date.parse(T) + s * 1000).toISOString();
const t = (s: number) => Date.parse(T) + s * 1000;
const fighter = { memberId: "m", name: "Minh", pet: { key: "pet.shiba", name: "Shiba" }, hp: 3 };
const base: FighterBattle = {
  id: "match",
  roomId: "room",
  status: "running",
  you: "challenger",
  stake: 10,
  pot: 20,
  challenger: fighter,
  opponent: fighter,
  expiresAt: null,
  round: null,
  past: [],
  result: null,
  yourMove: null,
  opponentReady: false,
  cookies: null,
};
const pastRound = (
  no: number,
  moves: PastRound["moves"],
  damage: PastRound["damage"],
  seconds: number,
): PastRound => ({ no, moves, damage, resolvedAt: at(seconds) });
const running = (no: number, opensIn: number, past: PastRound[] = []): FighterBattle => ({
  ...base,
  round: { no, opensAt: at(opensIn), deadlineAt: at(opensIn + 8) },
  past,
});
const finished = (
  outcome: "win" | "forfeit",
  winner: Side,
  past: PastRound[],
  seconds = 0,
): FighterBattle => ({
  ...base,
  status: "finished",
  past,
  result: { outcome, winner, endedAt: at(seconds) },
});
const moves = { challenger: "attack", opponent: "special" } as const;
const damage = { challenger: 0, opponent: 1 };
const r1 = pastRound(1, moves, damage, 13);
const r2 = pastRound(2, moves, damage, 23);
const r3 = pastRound(3, moves, damage, 33);
const first = running(1, 5);
const second = running(2, 15, [r1]);
const ended = finished("win", "challenger", [r1, r2, r3], 33);

/** Reads and ticks as the host sees them; returns what was said. */
function listener() {
  const seen = new Set<string>();
  return (battle: BattleView, at: number) => {
    const due = dueAnnouncements(battle, phaseAt(battle, t(at)), seen);
    if (!due) return null;
    for (const key of due.keys) seen.add(key);
    return { result: due.result?.no ?? null, start: due.start, end: due.end };
  };
}
const said = (result: number | null, start: number | null, end = false) => ({ result, start, end });

describe("dueAnnouncements", () => {
  it("start and result once each over repeated ticks and polls", () => {
    const hear = listener();
    expect(hear(first, 1)).toBeNull();
    expect(hear(first, 5)).toEqual(said(null, 1));
    for (const at of [6, 9, 12]) expect(hear({ ...first }, at)).toBeNull();
    expect(hear(second, 13)).toEqual(said(1, null));
    expect(hear({ ...second }, 14)).toBeNull();
    expect(hear(second, 15)).toEqual(said(null, 2));
    expect(hear(second, 16)).toBeNull();
    // A later read's clock a little behind puts the reveal back for a moment.
    expect(hear(second, 14.9)).toBeNull();
    expect(hear(second, 15.1)).toBeNull();
  });

  it("result and next start due together come as one message", () => {
    const hear = listener();
    hear(first, 5);
    expect(hear(second, 16)).toEqual(said(1, 2));
  });

  it("after a reload only the current state", () => {
    expect(listener()(second, 16)).toEqual(said(null, 2));
    expect(listener()(second, 14)).toEqual(said(1, null));
    expect(listener()(ended, 40)).toEqual(said(null, null, true));
  });

  it("several missed rounds announce only the latest", () => {
    const hear = listener();
    hear(first, 5);
    const fourth = running(4, 35, [r1, r2, r3]);
    expect(hear(fourth, 36)).toEqual(said(3, 4));
    expect(hear(fourth, 37)).toBeNull();
  });

  it("the end once", () => {
    const hear = listener();
    hear(first, 5);
    expect(hear(ended, 34)).toEqual(said(3, null));
    expect(hear(ended, 35)).toEqual(said(null, null, true));
    expect(hear(ended, 36)).toBeNull();
  });
});
