import { describe, expect, it } from "vitest";
import { phaseAt, roundResult } from "./phase";
import { PET_MOVES, roundDamage, type Side } from "./rules";
import type { FighterBattle, PastRound, SpectatorBattle } from "./view";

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
const r1 = pastRound(
  1,
  { challenger: "attack", opponent: "special" },
  { challenger: 0, opponent: 1 },
  0,
);
const first = running(1, 5);
const second = running(2, 2, [r1]);
const decided = finished("win", "challenger", [r1]);

describe("phaseAt", () => {
  it("each row of the phase table, and the exact instant of each boundary", () => {
    expect(phaseAt({ ...base, status: "open" }, t(0)).kind).toBe("open");
    expect(phaseAt({ ...base, status: "cancelled" }, t(0)).kind).toBe("ended");
    expect(phaseAt({ ...base, status: "expired" }, t(0)).kind).toBe("ended");
    expect(phaseAt(first, t(5) - 1)).toMatchObject({ kind: "ready" });
    expect(phaseAt(first, t(5))).toMatchObject({ kind: "choose" });
    expect(phaseAt(first, t(13) - 1)).toMatchObject({ kind: "choose" });
    expect(phaseAt(first, t(13))).toMatchObject({ kind: "resolving" });
    expect(phaseAt(second, t(2) - 1)).toEqual({ kind: "reveal", round: r1, final: false });
    expect(phaseAt(second, t(2))).toMatchObject({ kind: "choose" });
    expect(phaseAt(decided, t(2) - 1)).toEqual({ kind: "reveal", round: r1, final: true });
    expect(phaseAt(decided, t(2))).toEqual({ kind: "result" });
  });

  it("a give-up after resolved rounds goes straight to the result", () => {
    const gaveUp = finished("forfeit", "opponent", [r1], 1);
    expect(phaseAt(gaveUp, t(1))).toEqual({ kind: "result" });
  });

  it("a late reload skips the final reveal", () => {
    expect(phaseAt(decided, t(8))).toEqual({ kind: "result" });
  });

  it("a spectator view gives the same phases", () => {
    const { pot: _pot, yourMove: _move, opponentReady: _ready, cookies: _c, ...rest } = second;
    const seen: SpectatorBattle = { ...rest, you: "spectator", stake: null };
    for (const s of [0, 2, 10]) expect(phaseAt(seen, t(s))).toEqual(phaseAt(second, t(s)));
  });
});

describe("roundResult", () => {
  const moves = [...PET_MOVES, null];
  const pairs = moves.flatMap((a) => moves.map((b) => [a, b] as const));

  it.each(pairs)("challenger %s, opponent %s", (challenger, opponent) => {
    const both = { challenger, opponent };
    const round = pastRound(1, both, roundDamage(both), 0);
    expect(roundResult(round)).toEqual({
      damage: roundDamage(both),
      missed: { challenger: challenger === null, opponent: opponent === null },
    });
  });
});
