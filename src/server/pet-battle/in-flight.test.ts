import { afterEach, describe, expect, it, vi } from "vitest";
import { BATTLE_WRITES, createBattleGate } from "./in-flight";

type Gate = ReturnType<typeof createBattleGate>;

/** A call that stays in progress until it is settled by hand. */
function job(gate: Gate, key: string) {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const done = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const fn = vi.fn(() => done);
  const result = gate.run(key, fn);
  result.catch(() => {});
  return { fn, result, resolve, reject };
}
const flush = () => new Promise((r) => setImmediate(r));
const ran = { ran: true, value: undefined };

afterEach(() => vi.useRealTimers());

describe("battle write gate", () => {
  it("runs one per key; other keys are not held up", async () => {
    const gate = createBattleGate(BATTLE_WRITES);
    const a = job(gate, "a");
    const again = job(gate, "a");
    const b = job(gate, "b");
    await flush();
    expect([a, again, b].map((j) => j.fn.mock.calls.length)).toEqual([1, 0, 1]);
    a.resolve();
    await flush();
    expect(again.fn).toHaveBeenCalledTimes(1);
    again.resolve();
    b.resolve();
    expect(await Promise.all([a.result, again.result, b.result])).toEqual([ran, ran, ran]);
  });

  it("four wait in order, the next is refused at once", async () => {
    const gate = createBattleGate(BATTLE_WRITES);
    const jobs = Array.from({ length: 5 }, () => job(gate, "a"));
    const over = job(gate, "a");
    expect(await over.result).toEqual({ ran: false });
    expect(over.fn).not.toHaveBeenCalled();
    for (const [i, j] of jobs.entries()) {
      await flush();
      expect(jobs.map((x) => x.fn.mock.calls.length)).toEqual(jobs.map((_, k) => (k <= i ? 1 : 0)));
      j.resolve();
      expect(await j.result).toEqual(ran);
    }
  });

  it("a throw or rejection frees the slot and passes it on", async () => {
    const gate = createBattleGate(BATTLE_WRITES);
    const first = job(gate, "a");
    const thrown = gate.run("a", () => {
      throw new Error("sync");
    });
    const last = job(gate, "a");
    first.reject(new Error("async"));
    await expect(first.result).rejects.toThrow("async");
    await expect(thrown).rejects.toThrow("sync");
    await flush();
    expect(last.fn).toHaveBeenCalledTimes(1);
    last.resolve();
    await last.result;
    expect(gate.size()).toBe(0);
  });

  it("a waiter gives up after 5 s, does not run, and leaves the queue", async () => {
    vi.useFakeTimers();
    const gate = createBattleGate(BATTLE_WRITES);
    const first = job(gate, "a");
    const late = job(gate, "a");
    await vi.advanceTimersByTimeAsync(BATTLE_WRITES.waitMs);
    expect(await late.result).toEqual({ ran: false });
    // Its place is free again: four more wait.
    const next = Array.from({ length: 4 }, () => job(gate, "a"));
    const over = job(gate, "a");
    expect(await over.result).toEqual({ ran: false });
    for (const j of [first, ...next]) j.resolve();
    await Promise.all([first, ...next].map((j) => j.result));
    expect(late.fn).not.toHaveBeenCalled();
    expect(next.every((j) => j.fn.mock.calls.length === 1)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("no entry stays when idle", async () => {
    const gate = createBattleGate(BATTLE_WRITES);
    const jobs = [job(gate, "a"), job(gate, "a"), job(gate, "b")];
    expect(gate.size()).toBe(2);
    for (const j of jobs) j.resolve();
    await Promise.all(jobs.map((j) => j.result));
    expect(gate.size()).toBe(0);
  });
});
