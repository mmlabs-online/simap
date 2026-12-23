import { describe, expect, it, vi } from "vitest";
import type { BattleAnswer, FighterBattle, MyBattleState } from "@/lib/pet-battle/view";
import type { BattleFailure, BattleResult } from "./battle-api";
import { createBattleFlow, IDLE_FLOW } from "./battle-flow";
import * as fx from "./battle-fixtures";

const id = fx.waitingFixture.id;
const timed = <T>(value: T): BattleResult<T> => ({
  ok: true,
  value: { value, sentAtPerf: 0, receivedAtPerf: 0 },
});
const answer = (battle: FighterBattle): BattleResult<BattleAnswer> =>
  timed({ serverNow: fx.FIXTURE_NOW, battle });
const mine = (battle: FighterBattle | null): BattleResult<MyBattleState> =>
  timed({ ...fx.myStateFixture, battle });
const refused = (code: string, status = 422): BattleFailure => ({ ok: false, code, status });
const LOST: BattleFailure = { ok: false, code: "unavailable", status: null };

function setup(current: FighterBattle | null = null) {
  let n = 0;
  let state = IDLE_FLOW;
  const api = {
    open: vi.fn(async (_: { requestId: string; roomId: string; stake: number }) =>
      answer(fx.waitingFixture),
    ),
    accept: vi.fn(async (_id: string, _requestId: string) => answer(fx.runningFixture)),
    cancel: vi.fn(async (_id: string, _o?: { keepalive?: boolean }) => answer(fx.cancelledFixture)),
    mine: vi.fn(async () => mine(fx.waitingFixture)),
  };
  const on = {
    onBattle: vi.fn(),
    onMine: vi.fn(),
    onShow: vi.fn(),
    onStale: vi.fn(),
  };
  const flow = createBattleFlow({
    api,
    newId: () => `id-${++n}`,
    current: () => current,
    onChange: (s) => (state = s),
    ...on,
  });
  const ids = () => api.open.mock.calls.map(([i]) => i.requestId);
  return { flow, api, on, ids, state: () => state };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("open", () => {
  it("shows the opened challenge", async () => {
    const s = setup();
    await s.flow.open("r", 10);
    expect(s.on.onBattle).toHaveBeenCalledTimes(1);
    expect(s.on.onShow).toHaveBeenCalledWith(id);
    expect(s.state()).toEqual(IDLE_FLOW);
  });

  it("keeps the request id after an unknown outcome and renews it after a refusal", async () => {
    const s = setup();
    s.api.open.mockResolvedValueOnce(LOST).mockResolvedValueOnce(refused("too_far"));
    await s.flow.open("r", 1);
    expect(s.state().failure).toEqual(LOST);
    await s.flow.open("r", 1);
    expect(s.state().failure?.code).toBe("too_far");
    await s.flow.open("r", 1);
    const [a, b, c] = s.ids();
    expect(b).toBe(a);
    expect(c).not.toBe(b);
    expect(s.on.onStale).toHaveBeenCalled();
  });

  it("reads the own battle when already in one", async () => {
    const s = setup();
    s.api.open.mockResolvedValueOnce(refused("already_in_battle", 409));
    await s.flow.open("r", 1);
    expect(s.on.onMine).toHaveBeenCalledTimes(1);
  });

  it("sends one request at a time", async () => {
    const s = setup();
    await Promise.all([s.flow.open("r", 1), s.flow.open("r", 1)]);
    expect(s.api.open).toHaveBeenCalledTimes(1);
  });
});

describe("cancel", () => {
  it("cancels once, and keeps the challenge out of the live battle", async () => {
    const s = setup();
    await Promise.all([s.flow.cancel(id), s.flow.cancel(id)]);
    expect(s.api.cancel).toHaveBeenCalledTimes(1);
    expect(s.state().cancelling).toEqual([id]);
    expect(s.on.onBattle).toHaveBeenCalledTimes(1);
  });

  it("closed before the open answer arrives: cancelled when it does", async () => {
    const s = setup();
    const done = s.flow.open("r", 1);
    s.flow.sheetClosed();
    await done;
    expect(s.api.cancel).toHaveBeenCalledWith(id);
    expect(s.on.onShow).not.toHaveBeenCalled();
  });

  it.each(["during the request", "after it"])(
    "open answer lost, sheet closed %s: reads /me, then cancels, and never opens again",
    async (when) => {
      const s = setup();
      s.api.open.mockResolvedValueOnce(LOST);
      const done = s.flow.open("r", 1);
      if (when === "during the request") s.flow.sheetClosed();
      await done;
      if (when === "after it") s.flow.sheetClosed();
      await settle();
      expect(s.api.mine).toHaveBeenCalledTimes(1);
      expect(s.api.cancel).toHaveBeenCalledWith(id);
      expect(s.api.open).toHaveBeenCalledTimes(1);
    },
  );

  it("retries a failed cancel, then reads; the challenge is live again", async () => {
    const s = setup();
    s.api.cancel.mockResolvedValue(LOST);
    await s.flow.cancel(id);
    expect(s.api.cancel).toHaveBeenCalledTimes(2);
    expect(s.api.mine).toHaveBeenCalledTimes(1);
    expect(s.state().cancelling).toEqual([]);
  });

  it("challenge_gone because it was accepted: shows the match", async () => {
    const s = setup();
    s.api.cancel.mockResolvedValueOnce(refused("challenge_gone", 409));
    s.api.mine.mockResolvedValueOnce(mine(fx.runningFixture));
    await s.flow.cancel(id);
    expect(s.api.cancel).toHaveBeenCalledTimes(1);
    expect(s.on.onShow).toHaveBeenCalledWith(id);
    expect(s.state().cancelling).toEqual([]);
  });
});

describe("leaving the page", () => {
  it("dispose cancels an own open challenge", async () => {
    const s = setup(fx.waitingFixture);
    s.flow.dispose();
    await settle();
    expect(s.api.cancel).toHaveBeenCalledWith(id);
  });

  it.each([
    ["a running match", fx.runningFixture],
    ["nothing", null],
  ])("dispose and page hide leave %s alone", (_, current) => {
    const s = setup(current);
    s.flow.dispose();
    s.flow.pagehide();
    expect(s.api.cancel).not.toHaveBeenCalled();
  });

  it("page hide sends one kept-alive cancel", () => {
    const s = setup(fx.waitingFixture);
    s.flow.pagehide();
    expect(s.api.cancel).toHaveBeenCalledWith(id, { keepalive: true });
  });
});

describe("accept", () => {
  it("accepts and shows the match", async () => {
    const s = setup();
    await s.flow.accept(id);
    expect(s.on.onBattle).toHaveBeenCalledTimes(1);
    expect(s.on.onShow).toHaveBeenCalledWith(id);
  });

  it.each([
    "battles_off",
    "too_far",
    "no_pet",
    "own_challenge",
    "not_enough_points",
    "challenge_gone",
  ])("keeps the refusal %s and reads again", async (code) => {
    const s = setup();
    s.api.accept.mockResolvedValueOnce(refused(code));
    await s.flow.accept(id);
    expect(s.state().failure?.code).toBe(code);
    expect(s.on.onStale).toHaveBeenCalled();
    s.flow.reset();
    expect(s.state().failure).toBeNull();
  });

  it("same request id after an unknown outcome, a new one for another challenge", async () => {
    const s = setup();
    s.api.accept.mockResolvedValue(LOST);
    await s.flow.accept(id);
    await s.flow.accept(id);
    await s.flow.accept("other");
    const [a, b, c] = s.api.accept.mock.calls.map(([, requestId]) => requestId);
    expect(b).toBe(a);
    expect(c).not.toBe(b);
  });
});

/** An open request that answers when the test says so. */
function held<T>() {
  let release!: (v: T) => void;
  const promise = new Promise<T>((r) => (release = r));
  return { promise, release };
}

describe("a read that overtakes the answer", () => {
  it("closing the waiting sheet before the open answer: one cancel, never shown again", async () => {
    const s = setup(fx.waitingFixture);
    const open = held<BattleResult<BattleAnswer>>();
    s.api.open.mockReturnValueOnce(open.promise as never);
    const done = s.flow.open("r", 1);
    await s.flow.cancel(id);
    open.release(answer(fx.waitingFixture));
    await done;
    expect(s.api.cancel).toHaveBeenCalledTimes(1);
    expect(s.on.onShow).not.toHaveBeenCalled();
  });

  it("closing an accepted match before the open answer: not cancelled, not shown again", async () => {
    const s = setup(fx.runningFixture);
    const open = held<BattleResult<BattleAnswer>>();
    s.api.open.mockReturnValueOnce(open.promise as never);
    const done = s.flow.open("r", 1);
    s.flow.sheetClosed();
    open.release(answer(fx.waitingFixture));
    await done;
    expect(s.api.cancel).not.toHaveBeenCalled();
    expect(s.on.onShow).not.toHaveBeenCalled();
  });

  it("closing the sheet before the accept answer: not shown again", async () => {
    const s = setup();
    const accept = held<BattleResult<BattleAnswer>>();
    s.api.accept.mockReturnValueOnce(accept.promise as never);
    const done = s.flow.accept(id);
    s.flow.sheetClosed();
    accept.release(answer(fx.runningFixture));
    await done;
    expect(s.on.onBattle).toHaveBeenCalledTimes(1);
    expect(s.on.onShow).not.toHaveBeenCalled();
  });
});

describe("leaving after a lost answer", () => {
  it("cancelling the waiting sheet after a lost answer: the next open has a new request id", async () => {
    const s = setup();
    s.api.open.mockResolvedValueOnce(LOST);
    await s.flow.open("r", 1);
    await s.flow.cancel(id);
    await s.flow.open("r", 1);
    const [a, b] = s.ids();
    expect(b).not.toBe(a);
  });

  it("dispose reads /me and cancels the challenge", async () => {
    const s = setup();
    s.api.open.mockResolvedValueOnce(LOST);
    await s.flow.open("r", 1);
    s.flow.dispose();
    await settle();
    expect(s.api.mine).toHaveBeenCalledTimes(1);
    expect(s.api.cancel).toHaveBeenCalledWith(id);
  });

  it("cancelled from a read before the lost answer: one cancel, then a new request id", async () => {
    const s = setup();
    const open = held<BattleResult<BattleAnswer>>();
    s.api.open.mockReturnValueOnce(open.promise as never);
    const done = s.flow.open("r", 1);
    await s.flow.cancel(id);
    open.release(LOST);
    await done;
    await settle();
    expect(s.api.cancel).toHaveBeenCalledTimes(1);
    await s.flow.open("r", 1);
    const [a, b] = s.ids();
    expect(b).not.toBe(a);
  });

  it("closing the sheet after a lost answer: the next open has a new request id", async () => {
    const s = setup();
    s.api.open.mockResolvedValueOnce(LOST);
    await s.flow.open("r", 1);
    s.flow.sheetClosed();
    await settle();
    await s.flow.open("r", 1);
    const [a, b] = s.ids();
    expect(b).not.toBe(a);
  });

  it("a lost accept reads /me, so a match that started is found", async () => {
    const s = setup();
    s.api.accept.mockResolvedValueOnce(LOST);
    s.api.mine.mockResolvedValueOnce(mine(fx.runningFixture));
    const done = s.flow.accept(id);
    s.flow.sheetClosed();
    await done;
    expect(s.on.onMine).toHaveBeenCalledTimes(1);
  });
});

describe("after a successful answer", () => {
  it("open and accept read again, so the next wake is scheduled", async () => {
    const s = setup();
    await s.flow.open("r", 1);
    expect(s.on.onStale).toHaveBeenCalledTimes(1);
    await s.flow.accept(id);
    expect(s.on.onStale).toHaveBeenCalledTimes(2);
  });
});
