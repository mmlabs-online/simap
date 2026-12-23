import { describe, expect, it } from "vitest";
import {
  advance,
  CHOOSE_MS,
  firstRound,
  GET_READY_MS,
  giveUp,
  pickMove,
  roundOpensAt,
  SHOW_MS,
  standingOf,
  type Advance,
  type Round,
} from "./match";
import type { PetMove, Side } from "./rules";

const START = 1_000_000;
const FIRST_DEADLINE = START + 13_000;

/** Picks in the round that is open at `now`; fails the test if refused. */
function pick(rounds: readonly Round[], side: Side, move: PetMove, now: number) {
  const open = advance(START, rounds, now).rounds.at(-1) as Round;
  const res = pickMove(START, rounds, side, open.no, move, now);
  expect(res.ok).toBe(true);
  return res;
}

describe("timing", () => {
  it("first round timing", () => {
    const state = advance(START, [], START);
    expect(state.rounds).toEqual([firstRound(START)]);
    expect(state.changed).toEqual(state.rounds);
    expect(state.rounds[0].deadlineAt).toBe(FIRST_DEADLINE);
    expect(roundOpensAt(state.rounds[0])).toBe(START + GET_READY_MS);
    expect(state.result).toBeNull();
  });

  it("deadline boundary", () => {
    const rounds = [firstRound(START)];
    const early = pickMove(START, rounds, "challenger", 1, "attack", FIRST_DEADLINE - 1);
    expect(early.ok).toBe(true);
    expect(early.rounds[0].resolvedAt).toBeNull();
    expect(early.changed.map((r) => r.no)).toEqual([1]);
    expect(rounds[0].moves.challenger).toBeNull();

    const late = pickMove(START, rounds, "challenger", 1, "attack", FIRST_DEADLINE);
    expect(late).toMatchObject({ ok: false, code: "round_closed" });
    expect(late.rounds[0].resolvedAt).toBe(FIRST_DEADLINE);
    expect(late.changed.map((r) => r.no)).toEqual([1, 2]);
  });

  it("both chosen resolves early", () => {
    const now = START + 7_000;
    const one = pick([], "challenger", "special", START + 6_000);
    const two = pick(one.rounds, "opponent", "guard", now);
    expect(two.rounds[0]).toMatchObject({ resolvedAt: now, damage: { opponent: 2 } });
    expect(two.rounds[1].deadlineAt).toBe(now + SHOW_MS + CHOOSE_MS);
    expect(two.changed.map((r) => r.no)).toEqual([1, 2]);
    expect(two.standing.hp).toEqual({ challenger: 3, opponent: 1 });
    expect(standingOf(two.rounds)).toEqual(two.standing);
  });
});

describe("overdue rounds", () => {
  const later = START + 3_600_000;

  it("overdue rounds resolve in order", () => {
    const none = advance(START, [], later);
    expect(none.rounds.map((r) => r.resolvedAt)).toEqual([FIRST_DEADLINE, FIRST_DEADLINE + 10_000]);
    expect(none.result).toEqual({
      outcome: "void",
      winner: null,
      endedAt: FIRST_DEADLINE + 10_000,
    });

    const one = pick([], "challenger", "attack", START + 6_000);
    const state = advance(START, one.rounds, later);
    expect(state.rounds.map((r) => r.no)).toEqual([1, 2]);
    for (const r of state.rounds) expect(r.resolvedAt).toBe(r.deadlineAt);
    expect(state.standing.hp).toEqual({ challenger: 3, opponent: 2 });
    // The opponent never chose, so its two misses void the match.
    expect(state.result).toEqual({
      outcome: "void",
      winner: null,
      endedAt: FIRST_DEADLINE + SHOW_MS + CHOOSE_MS,
    });
  });

  it("forfeits at the right round", () => {
    let state: Advance = pick([], "challenger", "attack", START + 6_000);
    state = pick(state.rounds, "opponent", "attack", START + 7_000);
    state = pick(state.rounds, "challenger", "attack", START + 10_000);
    const end = advance(START, state.rounds, later);
    expect(end.rounds).toHaveLength(3);
    expect(end.result).toEqual({
      outcome: "forfeit",
      winner: "challenger",
      endedAt: end.rounds[2].deadlineAt,
    });
  });

  it("read time does not change the result", () => {
    const one = pick([], "challenger", "guard", START + 6_000);
    const two = pick(one.rounds, "opponent", "attack", START + 7_000);
    const once = advance(START, two.rounds, later);

    let rows = two.rounds;
    for (let now = START + 8_000; now <= START + 60_000; now += 700) {
      const step = advance(START, rows, now);
      rows = step.rounds;
      if (step.result) break;
    }
    const final = advance(START, rows, later);
    expect(final.rounds).toEqual(once.rounds);
    expect(final.result).toEqual(once.result);
    expect(final.standing).toEqual(once.standing);
    expect(final.changed).toEqual([]);
    expect(advance(START, [...once.rounds].reverse(), later).rounds).toEqual(once.rounds);
  });
});

describe("pick refusals and re-send", () => {
  const picked = () => pick([], "challenger", "attack", START + 6_000).rounds;

  it("returns the first result for the same move, open or resolved", () => {
    const open = pickMove(START, picked(), "challenger", 1, "attack", START + 7_000);
    expect(open).toMatchObject({ ok: true, replay: true, changed: [] });
    const resolved = pickMove(START, picked(), "challenger", 1, "attack", FIRST_DEADLINE + 1);
    expect(resolved).toMatchObject({ ok: true, replay: true });
    expect(resolved.rounds[0].moves).toEqual({ challenger: "attack", opponent: null });
  });

  it("refuses another move", () => {
    const res = pickMove(START, picked(), "challenger", 1, "guard", START + 7_000);
    expect(res).toMatchObject({ ok: false, code: "already_picked", changed: [] });
  });

  it.each<[string, number, number]>([
    ["during get ready", 1, START + 4_999],
    ["a past round", 1, FIRST_DEADLINE + SHOW_MS],
    ["during the show", 2, FIRST_DEADLINE + SHOW_MS - 1],
    ["a future round", 3, FIRST_DEADLINE + SHOW_MS],
    ["an ended match", 2, START + 3_600_000],
  ])("closes the round: %s", (_, roundNo, now) => {
    const res = pickMove(START, [firstRound(START)], "opponent", roundNo, "guard", now);
    expect(res).toMatchObject({ ok: false, code: "round_closed" });
  });
});

describe("give up", () => {
  it("gives the opponent the win at once", () => {
    const now = START + 6_000;
    const res = giveUp(START, [], "challenger", now);
    expect(res.result).toEqual({ outcome: "forfeit", winner: "opponent", endedAt: now });
    expect(res.rounds[0].resolvedAt).toBeNull();
  });

  it("keeps a result already decided by overdue rounds", () => {
    const res = giveUp(START, [], "challenger", START + 3_600_000);
    expect(res.result).toMatchObject({ outcome: "void", winner: null });
  });
});

describe("longest match ends within 105 s", () => {
  it("with both picks at the last moment of all 10 rounds", () => {
    let state = advance(START, [], START);
    while (!state.result) {
      const now = (state.rounds.at(-1) as Round).deadlineAt - 1;
      state = pick(state.rounds, "challenger", "guard", now);
      state = pick(state.rounds, "opponent", "guard", now);
    }
    expect(state.rounds).toHaveLength(10);
    expect(state.result.outcome).toBe("draw");
    expect(state.result.endedAt + SHOW_MS).toBeLessThanOrEqual(START + 105_000);
  });

  it("with every other round left to time out", () => {
    let state = advance(START, [], START);
    while (!state.result) {
      const open = state.rounds.at(-1) as Round;
      if (open.no % 2) {
        state = pick(state.rounds, "challenger", "guard", open.deadlineAt - 1);
        state = pick(state.rounds, "opponent", "guard", open.deadlineAt - 1);
      } else {
        state = advance(START, state.rounds, open.deadlineAt);
      }
    }
    expect(state.rounds).toHaveLength(10);
    expect(state.result.endedAt + SHOW_MS).toBeLessThanOrEqual(START + 105_000);
  });
});
