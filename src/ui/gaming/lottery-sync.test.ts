import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LotteryStateDto } from "@/lib/lottery/types";
import type { LotteryApi, LotteryResult, TimedLotteryState } from "./lottery-api";
import { draw, lotteryState } from "./lottery-fixtures";
import {
  BOUNDARY_MARGIN_MS,
  createLotterySync,
  LOTTERY_POLL_MS,
  SETTLE_RETRIES,
  SETTLE_RETRY_MS,
  type LotterySnapshot,
} from "./lottery-sync";

// perfNow is 0 at the read; the state's serverNow (08:00:00Z) is the clock.
const timed = (state: LotteryStateDto): LotteryResult<TimedLotteryState> => ({
  ok: true,
  value: { state, sentAtPerf: 0, receivedAtPerf: 0 },
});

function setup(visible = true) {
  const answers: LotteryResult<TimedLotteryState>[] = [];
  const pending: ((r: LotteryResult<TimedLotteryState>) => void)[] = [];
  let auto: LotteryResult<TimedLotteryState> = timed(lotteryState());
  const state = vi.fn(
    () =>
      new Promise<LotteryResult<TimedLotteryState>>((resolve) => {
        if (answers.length) resolve(answers.shift()!);
        else pending.push(resolve);
      }),
  );
  const seen: LotterySnapshot[] = [];
  const errors: string[] = [];
  const vis = { v: visible };
  const sync = createLotterySync({
    api: { state } as unknown as Pick<LotteryApi, "state">,
    perfNow: () => 0,
    isVisible: () => vis.v,
    onState: (s) => seen.push(s),
    onError: (c) => errors.push(c),
  });
  const answer = async (r: LotteryResult<TimedLotteryState> = auto) => {
    pending.shift()!(r);
    await vi.advanceTimersByTimeAsync(0);
  };
  return {
    sync,
    state,
    seen,
    errors,
    vis,
    answer,
    setAuto: (r: LotteryResult<TimedLotteryState>) => (auto = r),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("lottery-sync", () => {
  it("refresh coalesces (one in flight, one follow-up)", async () => {
    const t = setup();
    t.sync.start();
    t.sync.refresh();
    t.sync.refresh();
    t.sync.refresh();
    expect(t.state).toHaveBeenCalledTimes(1);
    await t.answer();
    expect(t.state).toHaveBeenCalledTimes(2);
    await t.answer();
    expect(t.state).toHaveBeenCalledTimes(2);
    expect(t.seen).toHaveLength(2);
    t.sync.dispose();
  });

  it("polls every 15 s only while not live and visible; stops when live", async () => {
    const t = setup();
    t.sync.start();
    await t.answer(timed(lotteryState({ selling: null })));
    await vi.advanceTimersByTimeAsync(LOTTERY_POLL_MS);
    expect(t.state).toHaveBeenCalledTimes(2);
    await t.answer(timed(lotteryState({ selling: null })));
    t.vis.v = false;
    await vi.advanceTimersByTimeAsync(LOTTERY_POLL_MS * 2);
    expect(t.state).toHaveBeenCalledTimes(2);
    t.vis.v = true;
    t.sync.setLive(true);
    await vi.advanceTimersByTimeAsync(LOTTERY_POLL_MS * 2);
    expect(t.state).toHaveBeenCalledTimes(2);
    t.sync.setLive(false);
    await vi.advanceTimersByTimeAsync(LOTTERY_POLL_MS);
    expect(t.state).toHaveBeenCalledTimes(3);
    t.sync.dispose();
  });

  it("schedules one re-read at the next boundary + 1 s (sales close, draw time); hidden tab skips it and re-reads on visible", async () => {
    const t = setup();
    t.sync.setLive(true);
    t.sync.start();
    await t.answer(); // 08:00:00; sales close 08:59, draw 09:00
    const toClose = 59 * 60_000 + BOUNDARY_MARGIN_MS;
    await vi.advanceTimersByTimeAsync(toClose - 1);
    expect(t.state).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.state).toHaveBeenCalledTimes(2);
    // Next read: server is at 08:59:01; the next boundary is the draw time.
    await t.answer(
      timed(lotteryState({ serverNow: "2026-12-15T08:59:01Z", closing: draw(), selling: null })),
    );
    await vi.advanceTimersByTimeAsync(0);
    t.vis.v = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.state).toHaveBeenCalledTimes(2);
    t.vis.v = true;
    t.sync.visible();
    expect(t.state).toHaveBeenCalledTimes(3);
    t.sync.dispose();
  });

  it("settling: retries 3 times at 2 s, then waits for a signal", async () => {
    const t = setup();
    t.sync.setLive(true);
    t.sync.start();
    const settling = timed(lotteryState({ settling: true }));
    await t.answer(settling);
    for (let i = 1; i <= SETTLE_RETRIES; i++) {
      await vi.advanceTimersByTimeAsync(SETTLE_RETRY_MS);
      expect(t.state).toHaveBeenCalledTimes(i + 1);
      await t.answer(settling);
    }
    await vi.advanceTimersByTimeAsync(SETTLE_RETRY_MS * 3);
    expect(t.state).toHaveBeenCalledTimes(SETTLE_RETRIES + 1);
    t.sync.refresh();
    expect(t.state).toHaveBeenCalledTimes(SETTLE_RETRIES + 2);
    t.sync.dispose();
  });

  it("stop() clears timers and drops a late answer; a failed read reports an error and keeps going", async () => {
    const t = setup();
    t.sync.setLive(true);
    t.sync.start();
    t.sync.stop();
    await t.answer();
    expect(t.seen).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(t.state).toHaveBeenCalledTimes(1);
    t.sync.start();
    await t.answer({ ok: false, code: "unavailable", status: null });
    expect(t.errors).toEqual(["unavailable"]);
    expect(t.seen).toHaveLength(0);
    t.sync.refresh();
    await t.answer();
    expect(t.seen).toHaveLength(1);
    t.sync.dispose();
  });
});
