import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TugResultAnswer } from "@/lib/tug/play";
import type { BattleResult } from "../pet-battle/battle-api";
import { createResultSender, type SenderPage } from "./result-sender";
import { game } from "./tug-fixtures";

type Answer = BattleResult<TugResultAnswer>;

const PLAY = {
  id: "play-1",
  opponent: "cat",
  status: "won",
  reward: 50,
  rewardPaid: true,
} as const;
const OK: Answer = { ok: true, value: { value: { play: PLAY }, sentAtPerf: 0, receivedAtPerf: 0 } };
const no = (code: string, status: number | null, retryAfterS?: number): Answer => ({
  ok: false,
  code,
  status,
  retryAfterS,
});
const DOWN = no("unavailable", 503);

beforeEach(() => vi.useFakeTimers({ now: 0 }));
afterEach(() => vi.useRealTimers());

function page() {
  const listeners: [string, (e: Event) => void][] = [];
  const target = {
    addEventListener: (type: string, fn: (e: Event) => void) => void listeners.push([type, fn]),
    removeEventListener: (type: string, fn: (e: Event) => void) => {
      const i = listeners.findIndex(([t, f]) => t === type && f === fn);
      if (i >= 0) listeners.splice(i, 1);
    },
  };
  const doc = { ...target, visibilityState: "visible" };
  const p: SenderPage = { win: target, doc };
  return {
    p,
    doc,
    types: () => listeners.map(([t]) => t).sort(),
    fire: (type: string, e: unknown = {}) => {
      for (const [t, fn] of [...listeners]) if (t === type) fn(e as Event);
    },
  };
}

/** A job whose tries get `answers` in turn, the last one for ever; `at` is when each was made. */
function run(answers: Answer[], o: { deadline?: number; owner?: string } = {}) {
  const pg = page();
  const sender = createResultSender({ perfNow: () => Date.now(), page: () => pg.p });
  const at: number[] = [];
  const send = vi.fn(async () => {
    at.push(Date.now());
    return answers[Math.min(at.length - 1, answers.length - 1)]!;
  });
  const owner = o.owner ?? "a";
  sender.start({ owner, game: game(), deadline: o.deadline ?? 120_000, send });
  return { sender, send, at, pg, job: () => sender.job(owner)! };
}

describe("result sender", () => {
  it("waits 1, 2, 4, 8, 10, 10 s between tries of the same call", async () => {
    const r = run([DOWN]);
    await vi.advanceTimersByTimeAsync(35_000);
    expect(r.at).toEqual([0, 1000, 3000, 7000, 15_000, 25_000, 35_000]);
    expect(r.job()).toMatchObject({ retrying: true, outcome: null });
  });

  it("waits for a longer Retry-After, not a shorter one", async () => {
    const r = run([no("too_many_tug_requests", 429, 6), no("x", 429, 1), DOWN]);
    await vi.advanceTimersByTimeAsync(8000);
    expect(r.at).toEqual([0, 6000, 8000]);
  });

  it.each([
    no("unavailable", null),
    no("too_many_tug_requests", 429),
    no("internal", 500),
    no("unavailable", 503),
    no("internal", 200),
    no("unauthenticated", null),
    no("org_maintenance", null),
    no("org_required", null),
    no("forbidden", null),
  ])("tries again after %o, and takes the result", async (failure) => {
    const r = run([failure, OK]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(r.send).toHaveBeenCalledTimes(2);
    expect(r.job()).toMatchObject({ retrying: false, outcome: { ok: true, play: PLAY } });
  });

  it.each([
    no("invalid_request", 400),
    no("not_found", 404),
    no("play_closed", 409),
    no("invalid_timeline", 422),
    no("not_allowed", 422),
    no("member_deactivated", null),
  ])("stops on %o", async (failure) => {
    const r = run([failure]);
    await vi.advanceTimersByTimeAsync(200_000);
    expect(r.send).toHaveBeenCalledTimes(1);
    expect(r.job().outcome).toEqual({ ok: false, code: (failure as { code: string }).code });
  });

  it("tries last at the deadline; without an answer it is unconfirmed", async () => {
    const r = run([DOWN], { deadline: 20_000 });
    await vi.advanceTimersByTimeAsync(200_000);
    expect(r.at).toEqual([0, 1000, 3000, 7000, 15_000, 20_000]);
    expect(r.job().outcome).toEqual({ ok: false, code: "unconfirmed" });
  });

  it.each([OK, no("play_closed", 409)])("uses the answer of the last try: %o", async (answer) => {
    const r = run([DOWN, DOWN, answer], { deadline: 2500 });
    await vi.advanceTimersByTimeAsync(2500);
    expect(r.at).toEqual([0, 1000, 2500]);
    expect(r.job().outcome).toEqual(
      answer.ok ? { ok: true, play: PLAY } : { ok: false, code: "play_closed" },
    );
  });

  it("tries at once when online or visible again, one try at a time", async () => {
    let done = (_: Answer) => {};
    const pg = page();
    const sender = createResultSender({ perfNow: () => Date.now(), page: () => pg.p });
    const send = vi.fn(() => new Promise<Answer>((r) => (done = r)));
    sender.start({ owner: "a", game: game(), deadline: 120_000, send });
    pg.fire("online");
    pg.fire("visibilitychange");
    expect(send).toHaveBeenCalledTimes(1);
    done(DOWN);
    await vi.advanceTimersByTimeAsync(0);
    pg.fire("online");
    pg.fire("online");
    expect(send).toHaveBeenCalledTimes(2);
    done(DOWN);
    await vi.advanceTimersByTimeAsync(0);
    pg.doc.visibilityState = "hidden";
    pg.fire("visibilitychange");
    expect(send).toHaveBeenCalledTimes(2);
    pg.doc.visibilityState = "visible";
    pg.fire("visibilitychange");
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("guards a reload only while pending", async () => {
    const r = run([DOWN, OK]);
    expect(r.pg.types()).toEqual(["beforeunload", "online", "visibilitychange"]);
    const e = { preventDefault: vi.fn(), returnValue: undefined as unknown };
    r.pg.fire("beforeunload", e);
    expect(e.preventDefault).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(r.pg.types()).toEqual([]);
  });

  it("keeps owners apart and clears only an answered job", async () => {
    const r = run([DOWN, OK]);
    expect(r.sender.job("b")).toBeNull();
    r.sender.clear("a");
    expect(r.sender.job("a")).not.toBeNull();
    const other = vi.fn(async () => OK);
    r.sender.start({ owner: "a", game: game(), deadline: 120_000, send: other });
    expect(other).not.toHaveBeenCalled();
    r.sender.start({ owner: "b", game: game(), deadline: 120_000, send: other });
    expect(other).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    r.sender.clear("a");
    expect(r.sender.job("a")).toBeNull();
    expect(r.sender.job("b")).not.toBeNull();
  });

  it("tells a subscriber every change until it leaves", async () => {
    const r = run([DOWN, DOWN, OK]);
    const fn = vi.fn();
    const off = r.sender.subscribe("a", fn);
    await vi.advanceTimersByTimeAsync(0);
    expect(fn).toHaveBeenLastCalledWith(expect.objectContaining({ retrying: true }));
    off();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
