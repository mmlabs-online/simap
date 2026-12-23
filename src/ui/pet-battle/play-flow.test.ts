import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mergeBattle } from "@/lib/pet-battle/sheet";
import type { BattleAnswer, FighterBattle } from "@/lib/pet-battle/view";
import type { BattleFailure, BattleResult } from "./battle-api";
import * as fx from "./battle-fixtures";
import { createPlayFlow, IDLE_PLAY, PLAY_TIMEOUT_MS, RESEND_MS } from "./play-flow";

const id = fx.runningFixture.id;
const answer = (battle: FighterBattle): BattleResult<BattleAnswer> => ({
  ok: true,
  value: { value: { serverNow: fx.FIXTURE_NOW, battle }, sentAtPerf: 0, receivedAtPerf: 0 },
});
const refused = (code: string): BattleFailure => ({ ok: false, code, status: 409 });
const LOST: BattleFailure = { ok: false, code: "unavailable", status: null };
const BUSY: BattleFailure = { ok: false, code: "too_many_battle_requests", status: 429 };

const round1 = fx.fighterBattle();
const chosen = fx.fighterBattle({ yourMove: "attack" });
const round2 = fx.fighterBattle({
  no: 2,
  opensIn: 3,
  past: [
    fx.pastRound(
      1,
      { challenger: "attack", opponent: "special" },
      { challenger: 0, opponent: 1 },
      1,
    ),
  ],
});
const gaveUp = fx.endedBattle({ outcome: "forfeit", winner: "opponent" });

function setup(start: FighterBattle = round1) {
  let battle = start;
  let state = IDLE_PLAY;
  const api = {
    move: vi.fn(async (..._: [string, number, string, AbortSignal?]) => answer(chosen)),
    giveUp: vi.fn(async (..._: [string, AbortSignal?]) => answer(gaveUp)),
    one: vi.fn(async (..._: [string, AbortSignal?]) => answer(battle)),
  };
  const onStale = vi.fn();
  const flow = createPlayFlow({
    api,
    // Perf time 0 is `FIXTURE_NOW`, the opening of round 1.
    current: () => ({
      battle,
      clock: { serverMs: Date.parse(fx.FIXTURE_NOW), atPerf: 0 },
    }),
    perfNow: () => Date.now(),
    onBattle: (t) => {
      const read = { serverNow: t.value.serverNow, battle: t.value.battle };
      battle = mergeBattle({ serverNow: fx.FIXTURE_NOW, battle }, read).battle;
    },
    onStale,
    onChange: (s) => (state = s),
  });
  return {
    flow,
    api,
    onStale,
    state: () => state,
    battle: () => battle,
    read: (b: FighterBattle) => (battle = b),
  };
}
const after = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});
afterEach(() => vi.useRealTimers());

describe("choose", () => {
  it("shows at once, and a second choice in the round is ignored", async () => {
    const s = setup();
    s.flow.choose("attack");
    expect(s.state().pick).toEqual({ matchId: id, round: 1, move: "attack" });
    s.flow.choose("guard");
    await after();
    s.flow.choose("special");
    expect(s.api.move).toHaveBeenCalledTimes(1);
    expect(s.battle().yourMove).toBe("attack");
    expect(s.onStale).toHaveBeenCalled();
  });

  it("is ignored outside an open round", () => {
    for (const b of [
      fx.fighterBattle({ opensIn: 5 }),
      fx.fighterBattle({ opensIn: -8 }),
      chosen,
      gaveUp,
    ]) {
      const s = setup(b);
      s.flow.choose("attack");
      expect(s.api.move).not.toHaveBeenCalled();
    }
  });

  it("a refusal reverts", async () => {
    const s = setup();
    s.api.move.mockResolvedValueOnce({ ok: false, code: "not_found", status: 404 });
    s.flow.choose("attack");
    await after();
    expect(s.state().pick).toBeNull();
    expect(s.state().note).toEqual({ matchId: id, round: 1, kind: "failed" });
  });

  it("a network error sends the same move again", async () => {
    const s = setup();
    s.api.move.mockResolvedValueOnce(LOST);
    s.flow.choose("attack");
    await after(RESEND_MS);
    expect(s.api.move.mock.calls.map((c) => c.slice(0, 3))).toEqual([
      [id, 1, "attack"],
      [id, 1, "attack"],
    ]);
    expect(s.battle().yourMove).toBe("attack");
  });

  it("a busy refusal sends the same move again", async () => {
    const s = setup();
    s.api.move.mockResolvedValueOnce(BUSY);
    s.flow.choose("attack");
    await after(RESEND_MS);
    expect(s.api.move.mock.calls.map((c) => c.slice(0, 3))).toEqual([
      [id, 1, "attack"],
      [id, 1, "attack"],
    ]);
    expect(s.battle().yourMove).toBe("attack");
    expect(s.state().note).toBeNull();
  });

  it("a hung request is aborted and sent again", async () => {
    const s = setup();
    s.api.move.mockImplementationOnce(() => new Promise(() => {}));
    s.flow.choose("attack");
    await after(PLAY_TIMEOUT_MS + RESEND_MS);
    expect(s.api.move.mock.calls[0]![3]!.aborted).toBe(true);
    expect(s.api.move).toHaveBeenCalledTimes(2);
  });

  it("stops sending once the round is over", async () => {
    const s = setup();
    s.api.move.mockResolvedValue(LOST);
    s.flow.choose("attack");
    await after(20_000);
    expect(s.api.move.mock.calls.length).toBeLessThanOrEqual(8000 / RESEND_MS);
    expect(s.onStale).toHaveBeenCalledTimes(1);
    // The reason is kept for the round, so "No move" is explained.
    expect(s.state()).toMatchObject({ pick: null, note: { round: 1, kind: "unsent" } });
  });

  it("already_picked re-reads and the server's move wins", async () => {
    const s = setup();
    s.api.move.mockResolvedValueOnce(refused("already_picked"));
    s.api.one.mockResolvedValueOnce(answer(fx.fighterBattle({ yourMove: "guard" })));
    s.flow.choose("attack");
    await after();
    expect(s.battle().yourMove).toBe("guard");
    expect(s.state()).toEqual(IDLE_PLAY);
  });

  it("round_closed while the round is still open: sent once more", async () => {
    const s = setup();
    s.api.move.mockResolvedValue(refused("round_closed"));
    s.flow.choose("attack");
    await after(1000);
    expect(s.api.move).toHaveBeenCalledTimes(2);
    expect(s.state().note?.kind).toBe("late");
  });

  it("round_closed with the round over: a message", async () => {
    const s = setup();
    s.api.move.mockResolvedValueOnce(refused("round_closed"));
    s.api.one.mockResolvedValueOnce(answer(round2));
    s.flow.choose("attack");
    await after(1000);
    expect(s.api.move).toHaveBeenCalledTimes(1);
    expect(s.state()).toMatchObject({ pick: null, note: { round: 1, kind: "late" } });
  });

  it("a pending move is dropped when the round changes", async () => {
    const s = setup();
    s.api.move.mockResolvedValueOnce(LOST);
    s.flow.choose("attack");
    await after();
    s.read(round2);
    await after(RESEND_MS);
    expect(s.api.move).toHaveBeenCalledTimes(1);
  });

  it("a late answer after the next round moves nothing back and leaves its choice alone", async () => {
    const s = setup();
    let release!: (r: BattleResult<BattleAnswer>) => void;
    s.api.move.mockImplementationOnce(() => new Promise((r) => (release = r)));
    s.flow.choose("attack");
    s.read(round2);
    await after(3000);
    s.api.move.mockImplementationOnce(() => new Promise(() => {}));
    s.flow.choose("guard");
    release(refused("round_closed"));
    await after();
    expect(s.state()).toMatchObject({ pick: { round: 2, move: "guard" }, note: null });
    expect(s.battle()).toBe(round2);
    expect(s.api.one).not.toHaveBeenCalled();
  });
});

describe("give up", () => {
  it("only after the confirmation", async () => {
    const s = setup();
    s.flow.confirmGiveUp();
    s.flow.askGiveUp();
    await after(10_000);
    expect(s.api.giveUp).not.toHaveBeenCalled();
    s.flow.confirmGiveUp();
    s.flow.confirmGiveUp();
    await after();
    expect(s.api.giveUp).toHaveBeenCalledTimes(1);
    expect(s.battle().status).toBe("finished");
    expect(s.state().giveUp).toBeNull();
  });

  it("a lost answer is re-sent, and after five a message", async () => {
    const s = setup();
    s.api.giveUp.mockResolvedValue(LOST);
    s.flow.askGiveUp();
    s.flow.confirmGiveUp();
    await after(20_000);
    expect(s.api.giveUp).toHaveBeenCalledTimes(5);
    expect(s.state().giveUp).toEqual({ matchId: id, step: "failed" });
    s.api.giveUp.mockResolvedValue(answer(gaveUp));
    s.flow.confirmGiveUp();
    await after();
    expect(s.battle().status).toBe("finished");
  });

  it("a busy refusal retries the give up, then says it failed", async () => {
    const s = setup();
    s.api.giveUp.mockResolvedValue(BUSY);
    s.flow.askGiveUp();
    s.flow.confirmGiveUp();
    await after(20_000);
    expect(s.api.giveUp).toHaveBeenCalledTimes(5);
    expect(s.state().giveUp).toEqual({ matchId: id, step: "failed" });
  });

  it("the round resolving first: the server's result stands", async () => {
    const s = setup();
    const lost = fx.endedBattle({ outcome: "win", winner: "challenger" });
    s.api.giveUp.mockResolvedValueOnce(answer(lost));
    s.flow.askGiveUp();
    s.flow.confirmGiveUp();
    await after();
    expect(s.battle()).toEqual(lost);
  });

  it("nothing is sent on keep fighting or stop", async () => {
    const s = setup();
    s.flow.askGiveUp();
    s.flow.keepFighting();
    s.flow.confirmGiveUp();
    s.flow.askGiveUp();
    s.flow.stop();
    await after(10_000);
    expect(s.api.giveUp).not.toHaveBeenCalled();
    s.api.giveUp.mockResolvedValue(LOST);
    s.flow.askGiveUp();
    s.flow.confirmGiveUp();
    s.flow.stop();
    await after(10_000);
    expect(s.api.giveUp).toHaveBeenCalledTimes(1);
  });
});
