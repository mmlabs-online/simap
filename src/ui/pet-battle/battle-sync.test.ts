import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BattleResult } from "./battle-api";
import {
  createBattleSync,
  createEndReader,
  FIGHTER_POLL_MS,
  ownPollMs,
  READ_TIMEOUT_MS,
} from "./battle-sync";

type State = { serverNow: string; at: number | null };

beforeEach(() => vi.useFakeTimers({ now: 0 }));
afterEach(() => vi.useRealTimers());

const ok = (at: number | null): BattleResult<State> => ({
  ok: true,
  value: {
    value: { serverNow: new Date(Date.now()).toISOString(), at },
    sentAtPerf: Date.now(),
    receivedAtPerf: Date.now(),
  },
});

function setup() {
  const pending: { resolve: (r: BattleResult<State>) => void; signal: AbortSignal }[] = [];
  const visible = { value: true };
  const onValue = vi.fn();
  const onError = vi.fn();
  const sync = createBattleSync<State>({
    read: (signal) => new Promise((resolve) => pending.push({ resolve, signal })),
    wakeAt: (s) => s.at,
    margin: 250,
    perfNow: () => Date.now(),
    isVisible: () => visible.value,
    onValue,
    onError,
  });
  const answer = async (at: number | null = null) => {
    pending.at(-1)!.resolve(ok(at));
    await vi.advanceTimersByTimeAsync(0);
  };
  return { sync, pending, visible, onValue, onError, answer };
}
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("battle sync", () => {
  it("keeps one read in flight plus one follow-up", async () => {
    const s = setup();
    s.sync.start();
    s.sync.refresh();
    s.sync.refresh();
    expect(s.pending).toHaveLength(1);
    await s.answer();
    expect(s.pending).toHaveLength(2);
    await s.answer();
    expect(s.pending).toHaveLength(2);
    expect(s.onValue).toHaveBeenCalledTimes(2);
  });

  it("numbers the reads: refresh names the first one sent after the call", async () => {
    const s = setup();
    s.sync.start();
    // Read 1 is in flight: only the follow-up is new.
    expect(s.sync.refresh()).toBe(2);
    await s.answer();
    expect(s.onValue.mock.lastCall![2]).toBe(1);
    await s.answer();
    expect(s.onValue.mock.lastCall![2]).toBe(2);
    expect(s.sync.refresh()).toBe(3);
    await s.answer();
    expect(s.onValue.mock.lastCall![2]).toBe(3);
  });

  it("reads just after the boundary", async () => {
    const s = setup();
    s.sync.start();
    await s.answer(5000);
    await tick(5249);
    expect(s.pending).toHaveLength(1);
    await tick(1);
    expect(s.pending).toHaveLength(2);
  });

  it("retries at 0.5, 1 and 2 s while the boundary stays overdue", async () => {
    const s = setup();
    await tick(10_000);
    s.sync.start();
    await s.answer(9000);
    for (const [i, delay] of [500, 1000, 2000].entries()) {
      await tick(delay - 1);
      expect(s.pending).toHaveLength(i + 1);
      await tick(1);
      expect(s.pending).toHaveLength(i + 2);
      await s.answer(9000);
    }
    await tick(60_000);
    expect(s.pending).toHaveLength(4);
  });

  it("retries a failed read", async () => {
    const s = setup();
    s.sync.start();
    s.pending[0]!.resolve({ ok: false, code: "unavailable", status: null });
    await tick(500);
    expect(s.pending).toHaveLength(2);
    expect(s.onError).toHaveBeenCalledWith("unavailable");
  });

  it("polls only when asked and visible; a hidden tab makes no timed read", async () => {
    const s = setup();
    s.sync.start();
    await s.answer();
    await tick(10_000);
    expect(s.pending).toHaveLength(1);
    s.sync.setPoll(2000);
    await tick(2000);
    expect(s.pending).toHaveLength(2);
    await s.answer(Date.now() + 100);
    s.visible.value = false;
    await tick(10_000);
    expect(s.pending).toHaveLength(2);
    s.visible.value = true;
    s.sync.visible();
    expect(s.pending).toHaveLength(3);
    s.sync.setPoll(null);
    await s.answer();
    await tick(10_000);
    expect(s.pending).toHaveLength(3);
  });

  it("aborts a hung read after 4 s and reads again", async () => {
    const s = setup();
    s.sync.start();
    await tick(READ_TIMEOUT_MS);
    expect(s.pending[0]!.signal.aborted).toBe(true);
    expect(s.onError).toHaveBeenCalledWith("unavailable");
    await tick(500);
    expect(s.pending).toHaveLength(2);
    s.pending[0]!.resolve(ok(null));
    await tick(0);
    expect(s.onValue).not.toHaveBeenCalled();
  });

  it("drops a late answer after stop, and start, stop, start works", async () => {
    const s = setup();
    s.sync.start();
    s.sync.stop();
    s.sync.start();
    expect(s.pending).toHaveLength(2);
    s.pending[0]!.resolve(ok(null));
    await tick(0);
    expect(s.onValue).not.toHaveBeenCalled();
    await s.answer();
    expect(s.onValue).toHaveBeenCalledTimes(1);
    s.sync.stop();
    s.sync.refresh();
    await tick(60_000);
    expect(s.pending).toHaveLength(2);
  });
});

describe("ownPollMs", () => {
  const i = { live: false, roomId: "a", battleRoomId: null, stakeSheet: false };

  it("no poll without a live battle or a stake sheet, stream up or down", () => {
    expect(ownPollMs(i)).toBeNull();
    expect(ownPollMs({ ...i, live: true })).toBeNull();
  });

  it("polls while the stream cannot tell", () => {
    expect(ownPollMs({ ...i, stakeSheet: true })).toBe(FIGHTER_POLL_MS);
    expect(ownPollMs({ ...i, battleRoomId: "a" })).toBe(FIGHTER_POLL_MS);
    expect(ownPollMs({ ...i, live: true, battleRoomId: "b" })).toBe(FIGHTER_POLL_MS);
  });

  it("no poll while the stream of the battle's room is up", () => {
    expect(ownPollMs({ ...i, live: true, battleRoomId: "a" })).toBeNull();
    expect(ownPollMs({ ...i, live: true, stakeSheet: true })).toBeNull();
  });
});

describe("end reader", () => {
  const down = { ok: false as const, code: "unavailable", status: null };
  const found = { ok: true as const, value: {} as never };

  it("retries a failed read at 0.5, 1 and 2 s, then gives up", async () => {
    const read = vi.fn(async () => down);
    createEndReader({ read, stillLive: () => true, onAnswer: vi.fn() })("m");
    await tick(3500);
    expect(read).toHaveBeenCalledTimes(4);
    await tick(60_000);
    expect(read).toHaveBeenCalledTimes(4);
  });

  it("hands over the answer of a retry; one chain per battle", async () => {
    const read = vi.fn().mockResolvedValueOnce(down).mockResolvedValue(found);
    const onAnswer = vi.fn();
    const readEnd = createEndReader({ read, stillLive: () => true, onAnswer });
    readEnd("m");
    readEnd("m");
    await tick(500);
    expect(read).toHaveBeenCalledTimes(2);
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it("stops once the battle is no longer live", async () => {
    let live = true;
    const read = vi.fn(async () => down);
    createEndReader({ read, stillLive: () => live, onAnswer: vi.fn() })("m");
    await tick(0);
    live = false;
    await tick(60_000);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
