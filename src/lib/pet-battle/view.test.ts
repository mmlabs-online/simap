import { describe, expect, it } from "vitest";
import { advance, firstRound, giveUp, pickMove, type Round } from "./match";
import type { PetMove, Side } from "./rules";
import { battleViewFor, type BattleRecord, type BattleStatus } from "./view";

const START = 1_000_000;
const PICK_AT = START + 6_000;
const A = "a-member";
const B = "b-member";

const record = (status: BattleStatus, o: Partial<BattleRecord> = {}): BattleRecord => ({
  id: "m1",
  roomId: "r1",
  status,
  stake: 10,
  challenger: { memberId: A, name: "Lan", pet: { key: "pet.shiba", name: "Shiba" } },
  opponent:
    status === "running" || status === "finished"
      ? { memberId: B, name: "Minh", pet: { key: "pet.cat", name: "Cat" } }
      : null,
  openedAt: START,
  endedAt: status === "open" || status === "running" ? null : START + 60_000,
  outcome: status === "finished" ? "win" : null,
  winnerId: status === "finished" ? A : null,
  ...o,
});

const picked = (side: Side, move: PetMove, rounds: Round[] = [firstRound(START)]) =>
  pickMove(START, rounds, side, rounds.length, move, PICK_AT).rounds;

const BASE = [
  "challenger",
  "expiresAt",
  "id",
  "opponent",
  "past",
  "result",
  "roomId",
  "round",
  "stake",
  "status",
  "you",
];
const FIGHTER = [...BASE, "cookies", "opponentReady", "pot", "yourMove"].sort();

describe("battleViewFor", () => {
  it("challenger, opponent and spectator: exact keys per status", () => {
    for (const status of ["open", "cancelled", "expired", "running", "finished"] as const) {
      const rounds = status === "running" || status === "finished" ? [firstRound(START)] : [];
      const match = record(status);
      const fighters = match.opponent ? [A, B] : [A];
      for (const viewer of fighters) {
        expect(Object.keys(battleViewFor(viewer, match, rounds)).sort()).toEqual(FIGHTER);
      }
      for (const viewer of [null, "someone", ...(match.opponent ? [] : [B])]) {
        const view = battleViewFor(viewer, match, rounds);
        expect(view.you).toBe("spectator");
        expect(Object.keys(view).sort()).toEqual(BASE);
      }
    }
    const view = battleViewFor(null, record("running"), [firstRound(START)]);
    expect(view.challenger).toEqual({
      memberId: A,
      name: "Lan",
      pet: { key: "pet.shiba", name: "Shiba" },
      hp: 3,
    });
    expect(view.round).toEqual({
      no: 1,
      opensAt: new Date(START + 5_000).toISOString(),
      deadlineAt: new Date(START + 13_000).toISOString(),
    });
    expect(battleViewFor(A, record("open"), []).expiresAt).toBe(
      new Date(START + 120_000).toISOString(),
    );
  });

  it.each<Side>(["challenger", "opponent"])(
    "a pending move of the %s is only in its owner's view",
    (side) => {
      const rounds = picked(side, "special");
      const [owner, other] = side === "challenger" ? [A, B] : [B, A];
      expect(battleViewFor(owner, record("running"), rounds)).toMatchObject({
        yourMove: "special",
        opponentReady: false,
      });
      const theirs = battleViewFor(other, record("running"), rounds);
      expect(theirs).toMatchObject({ yourMove: null, opponentReady: true });
      expect(JSON.stringify(theirs)).not.toContain("special");
      expect(JSON.stringify(battleViewFor(null, record("running"), rounds))).not.toContain(
        "special",
      );
    },
  );

  it("a round left open by give-up is in nobody's view, not even as yourMove", () => {
    const rounds = giveUp(START, picked("challenger", "special"), "opponent", PICK_AT + 1).rounds;
    for (const viewer of [A, B, null]) {
      const view = battleViewFor(viewer, record("finished"), rounds);
      expect(view.round).toBeNull();
      expect(view.past).toEqual([]);
      expect(JSON.stringify(view)).not.toContain("special");
      if (view.you !== "spectator") expect(view.yourMove).toBeNull();
    }
  });

  it("spectator stake: a number while open, null otherwise; fighters always see it", () => {
    for (const status of ["open", "cancelled", "expired", "running", "finished"] as const) {
      expect(battleViewFor(null, record(status), []).stake).toBe(status === "open" ? 10 : null);
      expect(battleViewFor(A, record(status), []).stake).toBe(10);
    }
  });

  it("cookies: win, loss, draw, void; null until finished", () => {
    const cookies = (viewer: string, m: BattleRecord) => {
      const v = battleViewFor(viewer, m, []);
      return v.you === "spectator" ? undefined : v.cookies;
    };
    expect(cookies(A, record("finished"))).toBe(10);
    expect(cookies(B, record("finished"))).toBe(-10);
    expect(cookies(A, record("finished", { winnerId: B, outcome: "forfeit" }))).toBe(-10);
    for (const outcome of ["draw", "void"] as const) {
      expect(cookies(B, record("finished", { winnerId: null, outcome }))).toBe(0);
    }
    expect(cookies(A, record("running"))).toBeNull();
    expect(battleViewFor(null, record("finished", { winnerId: B }), []).result).toEqual({
      outcome: "win",
      winner: "opponent",
      endedAt: new Date(START + 60_000).toISOString(),
    });
  });

  it("HP from resolved rounds, both moves of which are shown", () => {
    const rounds = picked("opponent", "guard", picked("challenger", "special"));
    const view = battleViewFor(null, record("running"), [...rounds].reverse());
    expect([view.challenger.hp, view.opponent!.hp]).toEqual([3, 1]);
    expect(view.past).toEqual([
      {
        no: 1,
        moves: { challenger: "special", opponent: "guard" },
        damage: { challenger: 0, opponent: 2 },
        resolvedAt: new Date(PICK_AT).toISOString(),
      },
    ]);
    expect(view.round!.no).toBe(2);
    expect(advance(START, rounds, PICK_AT).rounds).toHaveLength(2);
  });
});
