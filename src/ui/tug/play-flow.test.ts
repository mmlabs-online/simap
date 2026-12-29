import { describe, expect, it, vi } from "vitest";
import type { TugMyState, TugResultAnswer, TugStartAnswer } from "@/lib/tug/play";
import { TUG_HOLD_KEY } from "@/lib/tug/hold-pref";
import { TUG_RULES_VERSION } from "@/lib/tug/rules";
import type { PlayResultInput, StartPlayInput } from "@/lib/validate/tug";
import type { BattleResult } from "../pet-battle/battle-api";
import {
  CLOSED_TUG,
  createTugFlow,
  LATE_START_MS,
  LEAVE_GUARD_MS,
  payBlock,
  preselect,
  RESULT_GUARD_MS,
  type TugPlayApi,
  type TugState,
} from "./play-flow";
import { createResultSender, type ResultSender } from "./result-sender";
import { ME, TARGET } from "./tug-fixtures";

/** The flow over an API that answers when the test says so, on a clock the test moves. */
export function harness(
  o: { me?: TugMyState; hold?: boolean; owner?: string; sender?: ResultSender } = {},
) {
  let now = 1000;
  let state: TugState = CLOSED_TUG;
  let ids = 0;
  const stored = new Map<string, string>(o.hold ? [[TUG_HOLD_KEY, "1"]] : []);
  const answers = {
    start: [] as ((r: BattleResult<TugStartAnswer>) => void)[],
    result: [] as ((r: BattleResult<TugResultAnswer>) => void)[],
  };
  const ok = <T>(value: T): BattleResult<T> => ({
    ok: true,
    value: { value, sentAtPerf: now, receivedAtPerf: now },
  });
  const api = {
    mine: vi.fn(async () => ok(o.me ?? ME)),
    start: vi.fn(
      (_: StartPlayInput) =>
        new Promise<BattleResult<TugStartAnswer>>((r) => answers.start.push(r)),
    ),
    result: vi.fn(
      (_: string, __: PlayResultInput) =>
        new Promise<BattleResult<TugResultAnswer>>((r) => answers.result.push(r)),
    ),
  } satisfies TugPlayApi;
  const sender = o.sender ?? createResultSender({ perfNow: () => now, page: () => null });
  const flow = createTugFlow({
    api,
    owner: o.owner ?? "org:lan",
    sender,
    newId: () => `id-${++ids}`,
    perfNow: () => now,
    storage: () => ({
      getItem: (k) => stored.get(k) ?? null,
      setItem: (k, v) => void stored.set(k, v),
    }),
    onChange: (s) => {
      state = s;
    },
  });
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return {
    api,
    flow,
    sender,
    stored,
    state: () => state,
    now: () => now,
    /** Moves the clock in the hook's 25 ms steps. */
    run(ms: number) {
      for (const end = now + ms; now < end;) {
        now = Math.min(end, now + 25);
        flow.tick();
      }
    },
    async open() {
      flow.open(TARGET);
      await settle();
    },
    async started(
      opponent: StartPlayInput["opponent"] = "cat",
      late: { serverNow?: string; status?: "running" | "lost" } = {},
    ) {
      answers.start.shift()!(
        ok({
          serverNow: late.serverNow ?? "2026-12-29T00:00:00.000Z",
          play: {
            id: "play-1",
            opponent,
            status: late.status ?? "running",
            rulesVersion: TUG_RULES_VERSION,
            seed: 7,
            startedAt: "2026-12-29T00:00:00.000Z",
            matchEndsAt: "2026-12-29T00:00:18.000Z",
            resultUntil: "2026-12-29T00:02:18.000Z",
            fee: 50,
            reward: 50,
          },
        }),
      );
      await settle();
    },
    async refuseStart(code: string, status: number | null = 409) {
      answers.start.shift()!({ ok: false, code, status });
      await settle();
    },
    async answered(play: Partial<TugResultAnswer["play"]> = {}) {
      answers.result.shift()!(
        ok({
          play: {
            id: "play-1",
            opponent: "cat",
            status: "lost",
            reward: 0,
            rewardPaid: false,
            ...play,
          },
        }),
      );
      await settle();
    },
    async refuseResult(code: string, status: number | null = 409) {
      answers.result.shift()!({ ok: false, code, status });
      await settle();
    },
  };
}

describe("tug flow", () => {
  it("sends the opponent, the tile and the rules version, and Go is 3 s after the answer", async () => {
    const h = harness();
    await h.open();
    expect(h.state()).toMatchObject({ phase: "choosing", selected: "dragon", me: ME });
    h.flow.select("cat");
    void h.flow.pay();
    expect(h.api.start).toHaveBeenCalledWith({
      requestId: "id-1",
      roomId: TARGET.roomId,
      x: TARGET.x,
      y: TARGET.y,
      opponent: "cat",
      rulesVersion: TUG_RULES_VERSION,
    });
    h.run(700);
    await h.started();
    h.run(25);
    expect(h.state().game).toMatchObject({ countdown: 3, mode: "tap" });
    h.run(2950);
    expect(h.state().game).toMatchObject({ countdown: 1 });
    expect(h.state().game!.match.tick).toBe(0);
    h.run(75);
    expect(h.state().game).toMatchObject({ countdown: 0 });
    expect(h.state().game!.match.tick).toBe(1);
  });

  it.each([
    ["beaten", true],
    ["open", false],
  ] as const)("fixes at Pay that a %s opponent pays nothing: %s", async (rung, beaten) => {
    const me = { ...ME, opponents: ME.opponents.map((o) => ({ ...o, state: rung })) };
    const h = harness({ me });
    await h.open();
    h.flow.select("cat");
    void h.flow.pay();
    await h.started("cat");
    expect(h.state().game!.beaten).toBe(beaten);
  });

  it("shows the answer, not the local winner, and no win or loss while checking", async () => {
    const h = harness();
    await h.open();
    void h.flow.pay();
    await h.started("dragon");
    h.run(19_000);
    // Nobody pressed: the browser's own match says the machine won.
    expect(h.state().game!.match.winner).toBe("machine");
    expect(h.state()).toMatchObject({ phase: "sending", result: null, failure: null });
    expect(h.api.result).toHaveBeenCalledWith("play-1", { hold: false, input: [] });
    await h.answered({ status: "won", reward: 500, rewardPaid: true });
    expect(h.state()).toMatchObject({ phase: "result", result: { status: "won", reward: 500 } });
  });

  it("takes no second start while paying, playing or sending; the mode is fixed from Pay", async () => {
    const h = harness({ hold: true });
    await h.open();
    expect(h.state().hold).toBe(true);
    void h.flow.pay();
    const busy = () => {
      void h.flow.pay();
      h.flow.setHold(false);
      h.flow.close();
      h.flow.open(TARGET);
      h.flow.again();
      expect(h.api.start).toHaveBeenCalledTimes(1);
      expect(h.state().hold).toBe(true);
      expect(h.state().phase).not.toBe("closed");
    };
    busy();
    await h.started("dragon");
    busy();
    h.run(19_000);
    expect(h.state().phase).toBe("sending");
    busy();
    expect(h.api.result).toHaveBeenCalledWith("play-1", { hold: true, input: [] });
    expect(h.api.result).toHaveBeenCalledTimes(1);
  });

  it("guards the buttons of a result for a second", async () => {
    const h = harness();
    await h.open();
    void h.flow.pay();
    await h.started("dragon");
    h.run(19_000);
    await h.answered();
    h.flow.close();
    h.flow.again();
    expect(h.state()).toMatchObject({ phase: "result", ready: false });
    h.run(RESULT_GUARD_MS - 25);
    expect(h.state().ready).toBe(false);
    h.run(25);
    expect(h.state().ready).toBe(true);
    h.flow.again();
    await new Promise((r) => setTimeout(r, 0));
    expect(h.state()).toMatchObject({ phase: "choosing", selected: "dragon", result: null });
    expect(h.api.mine).toHaveBeenCalledTimes(2);
    h.flow.close();
    expect(h.state().phase).toBe("closed");
  });

  it("returns to Choose with the message of a refused start", async () => {
    const h = harness();
    await h.open();
    void h.flow.pay();
    await h.refuseStart("machine_busy");
    expect(h.state()).toMatchObject({ phase: "choosing", error: "machine_busy", me: ME });
    void h.flow.pay();
    expect(h.api.start.mock.calls[1]![0].requestId).toBe("id-2");
  });

  it("shows the failure view when the result is not taken", async () => {
    const h = harness();
    await h.open();
    void h.flow.pay();
    await h.started("dragon");
    h.run(19_000);
    await h.refuseResult("play_closed");
    expect(h.state()).toMatchObject({ phase: "failed", failure: "play_closed", result: null });
  });

  it("records a press for the server", async () => {
    const h = harness();
    await h.open();
    void h.flow.pay();
    await h.started("dragon");
    h.run(3100);
    h.flow.press(true, h.now());
    h.flow.press(false, h.now() + 10);
    h.run(19_000);
    expect(h.api.result).toHaveBeenCalledWith("play-1", { hold: false, input: [2, 2] });
    expect(h.state().game!.pulls).toBe(1);
  });

  it("cannot pay while Pay is off", async () => {
    const h = harness({ me: { ...ME, balance: 10 } });
    await h.open();
    void h.flow.pay();
    expect(h.api.start).not.toHaveBeenCalled();
  });
});

describe("why Pay is off", () => {
  it.each([
    [{}, null],
    [{ pointsOn: false }, "points_off"],
    [{ enabled: false }, "tug_off"],
    [{ eventRunning: true }, "event_running"],
    [{ canPlay: false }, "not_allowed"],
    [{ balance: 49 }, "not_enough_points"],
    [{ balance: null }, "not_enough_points"],
    [{ busyUntil: "2026-12-29T00:00:10.000Z" }, "already_playing"],
    [{ busyUntil: "2026-12-28T00:00:00.000Z" }, null],
  ])("%j", (patch, code) => {
    expect(payBlock({ ...ME, ...patch })).toBe(code);
  });
});

describe("preselected opponent", () => {
  const rungs = (...states: ("open" | "beaten" | "locked")[]) =>
    ME.opponents.map((o, i) => ({ ...o, state: states[i]! }));

  it("is the highest open one, never a beaten one, and keeps the last choice while open", () => {
    const list = rungs("beaten", "beaten", "open", "locked", "locked");
    expect(preselect(list, null)).toBe("monkey");
    expect(preselect(list, "cat")).toBe("monkey");
    expect(preselect(rungs("open", "open", "open", "open", "open"), "cat")).toBe("cat");
    expect(preselect(rungs("beaten", "beaten", "beaten", "beaten", "beaten"), null)).toBeNull();
  });
});

const flush = () => new Promise((r) => setTimeout(r, 0));

/** A started match against the cat, 4 s in. */
async function playing(h = harness()) {
  await h.open();
  h.flow.select("cat");
  void h.flow.pay();
  await h.started("cat");
  h.run(4000);
  return h;
}

/** A start whose first answer was lost. */
async function unconfirmed(h = harness()) {
  await h.open();
  void h.flow.pay();
  await h.refuseStart("unavailable", null);
  return h;
}

describe("lost start", () => {
  it("sends the same body after 1, 2 and 4 s, then waits for Try again", async () => {
    const h = await unconfirmed();
    expect(h.state()).toMatchObject({ phase: "paying", net: "retrying", error: null });
    for (const [i, wait] of [1000, 2000, 4000].entries()) {
      h.run(wait - 25);
      expect(h.api.start).toHaveBeenCalledTimes(i + 1);
      h.run(25);
      expect(h.api.start).toHaveBeenCalledTimes(i + 2);
      await h.refuseStart("unavailable", i === 0 ? 503 : null);
    }
    expect(h.state()).toMatchObject({ phase: "paying", net: "stuck" });
    h.run(60_000);
    expect(h.api.start).toHaveBeenCalledTimes(4);
    h.flow.retry();
    expect(h.state().net).toBe("retrying");
    h.flow.retry();
    expect(h.api.start).toHaveBeenCalledTimes(5);
    const bodies = h.api.start.mock.calls.map((c) => c[0]);
    expect(bodies.map((b) => b.requestId)).toEqual(Array(5).fill("id-1"));
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
    await h.started("dragon");
    expect(h.state()).toMatchObject({ phase: "playing", net: "ok" });
  });

  it.each([
    ["internal", 200],
    ["internal", 500],
  ])("counts %s %i as lost", async (code, status) => {
    const h = harness();
    await h.open();
    void h.flow.pay();
    await h.refuseStart(code, status);
    expect(h.state()).toMatchObject({ phase: "paying", net: "retrying" });
  });

  it.each([
    ["too_many_tug_requests", 429],
    ["unauthenticated", null],
    ["org_maintenance", null],
  ])("keeps %s after a lost try unconfirmed; on the first try it refuses", async (code, status) => {
    const h = await unconfirmed();
    h.run(1000);
    await h.refuseStart(code, status);
    expect(h.state()).toMatchObject({ phase: "paying", net: "retrying" });

    const first = harness();
    await first.open();
    void first.flow.pay();
    await first.refuseStart(code, status);
    expect(first.state()).toMatchObject({ phase: "choosing", error: code });
  });

  it.each([
    ["invalid_request", 400],
    ["not_found", 404],
    ["machine_busy", 409],
    ["not_enough_points", 422],
  ])("ends with %s %i, and drops the question", async (code, status) => {
    const h = await unconfirmed();
    h.flow.ask();
    h.run(1000);
    await h.refuseStart(code, status);
    expect(h.state()).toMatchObject({
      phase: "choosing",
      net: "ok",
      error: code,
      leaving: false,
    });
  });

  const resultUntil = Date.parse("2026-12-29T00:02:18.000Z");
  const before = (ms: number) => new Date(resultUntil - ms).toISOString();

  it("plays a late start with 28 s left, and sends nothing with less or a match that is over", async () => {
    const enough = await unconfirmed();
    enough.run(1000);
    await enough.started("dragon", { serverNow: before(LATE_START_MS) });
    expect(enough.state().phase).toBe("playing");

    for (const late of [{ serverNow: before(LATE_START_MS - 1) }, { status: "lost" as const }]) {
      const h = await unconfirmed();
      h.run(1000);
      await h.started("dragon", late);
      expect(h.state()).toMatchObject({ phase: "failed", failure: "late_start", game: null });
      h.run(60_000);
      expect(h.api.result).not.toHaveBeenCalled();
      h.flow.close();
      expect(h.state().phase).toBe("closed");
    }
  });
});

describe("leaving", () => {
  it("asks, plays on, releases the button, and leaves only after a second", async () => {
    const h = await playing();
    h.flow.press(true, h.now());
    h.run(500);
    const tick = h.state().game!.match.tick;
    h.flow.close();
    expect(h.state()).toMatchObject({ phase: "playing", leaving: true, leaveReady: false });
    h.run(LEAVE_GUARD_MS - 25);
    expect(h.state().game!.match.tick).toBeGreaterThan(tick);
    h.flow.leave();
    expect(h.state().phase).toBe("playing");
    h.run(25);
    expect(h.state().leaveReady).toBe(true);
    h.flow.leave();
    expect(h.state().phase).toBe("closed");
    h.run(60_000);
    expect(h.api.result).not.toHaveBeenCalled();
    expect(h.sender.job("org:lan")).toBeNull();
  });

  it("never closes by close: the second one keeps playing, ask twice leaves the question up", async () => {
    const h = await playing();
    h.flow.close();
    h.flow.close();
    expect(h.state()).toMatchObject({ phase: "playing", leaving: false });
    h.flow.ask();
    h.flow.ask();
    expect(h.state()).toMatchObject({ phase: "playing", leaving: true });
    h.flow.stay();
    expect(h.state().leaving).toBe(false);
  });

  it("drops the question and sends when the match ends, with the release recorded", async () => {
    const h = await playing();
    h.flow.press(true, h.now());
    h.run(500);
    h.flow.ask();
    h.run(19_000);
    expect(h.state()).toMatchObject({ phase: "sending", leaving: false });
    expect(h.api.result).toHaveBeenCalledTimes(1);
    expect(h.api.result.mock.calls[0]![1].input).toHaveLength(2);
  });

  it("asks while a start is unconfirmed, not while it is just paying", async () => {
    const h = harness();
    await h.open();
    void h.flow.pay();
    h.flow.close();
    h.flow.ask();
    expect(h.state()).toMatchObject({ phase: "paying", leaving: false });
    await h.refuseStart("unavailable", null);
    h.flow.close();
    expect(h.state()).toMatchObject({ phase: "paying", leaving: true });
    h.run(LEAVE_GUARD_MS);
    h.flow.leave();
    h.run(60_000);
    expect(h.state().phase).toBe("closed");
    expect(h.api.start).toHaveBeenCalledTimes(2);
    // The answer of the try that was on its way changes nothing.
    await h.started("dragon");
    expect(h.state().phase).toBe("closed");
  });

  it("drop stops the start re-sends and the match; nothing is sent", async () => {
    const paying = await unconfirmed();
    paying.flow.drop();
    paying.run(60_000);
    expect(paying.api.start).toHaveBeenCalledTimes(1);
    const h = await playing();
    h.flow.drop();
    h.run(60_000);
    expect(h.state().phase).toBe("closed");
    expect(h.api.result).not.toHaveBeenCalled();
  });
});

describe("reopened while sending", () => {
  it("can be closed after a second, shows the send and then the result, and starts nothing", async () => {
    const h = await playing();
    h.run(19_000 - 4000);
    expect(h.state().phase).toBe("sending");
    h.run(RESULT_GUARD_MS);
    h.flow.close();
    expect(h.state().phase).toBe("closed");

    h.flow.open(TARGET);
    expect(h.state()).toMatchObject({ phase: "sending", ready: false });
    void h.flow.pay();
    h.flow.again();

    const other = harness({ sender: h.sender });
    other.flow.open(TARGET);
    expect(other.state()).toMatchObject({ phase: "sending" });
    expect(other.api.mine).not.toHaveBeenCalled();

    const elsewhere = harness({ sender: h.sender, owner: "other-org:lan" });
    await elsewhere.open();
    expect(elsewhere.state().phase).toBe("choosing");

    await h.answered({ status: "won", reward: 100, rewardPaid: true });
    expect(h.state()).toMatchObject({ phase: "result", result: { status: "won" } });
    expect(other.state()).toMatchObject({ phase: "result" });
    expect(h.api.start).toHaveBeenCalledTimes(1);
    expect(h.api.result).toHaveBeenCalledTimes(1);
  });

  it("starts nothing from a second sheet of the owner while a result is unsent", async () => {
    const h = await playing();
    const second = harness({ sender: h.sender });
    await second.open();
    h.run(19_000);
    void second.flow.pay();
    expect(second.state().phase).toBe("choosing");
    expect(second.api.start).not.toHaveBeenCalled();
    await h.answered();
    void second.flow.pay();
    expect(second.api.start).toHaveBeenCalledTimes(1);
  });

  it("keeps a result that came while closed until it was seen", async () => {
    const h = await playing();
    h.run(19_000);
    h.flow.close();
    await h.answered();
    h.flow.open(TARGET);
    expect(h.state()).toMatchObject({ phase: "result", ready: false });
    h.run(RESULT_GUARD_MS);
    h.flow.close();
    expect(h.sender.job("org:lan")).toBeNull();
    await h.open();
    expect(h.state().phase).toBe("choosing");
  });
});

describe("busy member", () => {
  const busy = { ...ME, busyUntil: "2026-12-29T00:00:03.000Z" };

  it("counts the seconds down, then reads mine again", async () => {
    const h = harness({ me: busy });
    await h.open();
    expect(h.state().busySeconds).toBe(3);
    h.run(1000);
    expect(h.state().busySeconds).toBe(2);
    h.api.mine.mockImplementation(async () => ({
      ok: true,
      value: { value: ME, sentAtPerf: h.now(), receivedAtPerf: h.now() },
    }));
    h.run(2000);
    await flush();
    expect(h.state()).toMatchObject({ busySeconds: null, me: ME });
    expect(h.api.mine).toHaveBeenCalledTimes(2);
  });

  it.each(["already_playing", "opponent_locked"])(
    "reads mine again after %s and keeps the message",
    async (code) => {
      const h = harness();
      await h.open();
      void h.flow.pay();
      await h.refuseStart(code);
      await flush();
      expect(h.api.mine).toHaveBeenCalledTimes(2);
      expect(h.state()).toMatchObject({ phase: "choosing", error: code });
    },
  );
});
