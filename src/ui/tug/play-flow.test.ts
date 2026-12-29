import { describe, expect, it, vi } from "vitest";
import type { TugMyState, TugResultAnswer, TugStartAnswer } from "@/lib/tug/play";
import { TUG_HOLD_KEY } from "@/lib/tug/hold-pref";
import { TUG_RULES_VERSION } from "@/lib/tug/rules";
import type { PlayResultInput, StartPlayInput } from "@/lib/validate/tug";
import type { BattleResult } from "../pet-battle/battle-api";
import {
  CLOSED_TUG,
  createTugFlow,
  payBlock,
  preselect,
  RESULT_GUARD_MS,
  type TugPlayApi,
  type TugState,
} from "./play-flow";
import { ME, TARGET } from "./tug-fixtures";

/** The flow over an API that answers when the test says so, on a clock the test moves. */
export function harness(o: { me?: TugMyState; hold?: boolean } = {}) {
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
  const flow = createTugFlow({
    api,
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
    async started(opponent: StartPlayInput["opponent"] = "cat") {
      answers.start.shift()!(
        ok({
          serverNow: "2026-12-29T00:00:00.000Z",
          play: {
            id: "play-1",
            opponent,
            status: "running",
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
    async refuseStart(code: string) {
      answers.start.shift()!({ ok: false, code, status: 409 });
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
    async refuseResult(code: string) {
      answers.result.shift()!({ ok: false, code, status: null });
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
    await h.refuseResult("unavailable");
    expect(h.state()).toMatchObject({ phase: "failed", failure: "unavailable", result: null });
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
