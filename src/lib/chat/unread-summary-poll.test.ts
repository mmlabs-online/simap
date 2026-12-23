import { describe, expect, it } from "vitest";
import {
  createUnreadSummaryPoll,
  type SummaryLoad,
  type UnreadSummary,
} from "./unread-summary-poll";
import { TITLE_POLL_MS } from "./unread-title-poll";

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
const ok = (mentions: number, notifications: number): SummaryLoad => ({
  ok: true,
  mentions,
  notifications,
});

function setup(results: (SummaryLoad | "throw")[] = []) {
  let nextId = 1;
  const timers = new Map<number, { fn: () => void; ms: number }>();
  const seen: UnreadSummary[] = [];
  const loaded: (string | null)[] = [];
  const resolvers: ((r: SummaryLoad) => void)[] = [];
  let i = 0;
  const poll = createUnreadSummaryPoll({
    load: (ex) => {
      loaded.push(ex);
      const r = results[i++];
      if (r === undefined) return new Promise((res) => resolvers.push(res));
      return r === "throw" ? Promise.reject(new Error("x")) : Promise.resolve(r);
    },
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimer: (h) => void timers.delete(h as number),
    onSummary: (s) => seen.push(s),
  });
  const fire = async () => {
    const [id, t] = [...timers.entries()][0];
    timers.delete(id);
    t.fn();
    await flush();
  };
  return { poll, timers, seen, loaded, resolvers, fire };
}

describe("createUnreadSummaryPoll", () => {
  it("loads at once and every TITLE_POLL_MS, also while hidden", async () => {
    const s = setup([ok(1, 2), ok(3, 4)]);
    s.poll.update({ roomId: null, hidden: true });
    await flush();
    expect(s.loaded).toEqual([null]);
    expect(s.seen.at(-1)).toEqual({ mentions: 1, notifications: 2 });
    expect([...s.timers.values()].map((t) => t.ms)).toEqual([TITLE_POLL_MS]);
    await s.fire();
    expect(s.loaded).toEqual([null, null]);
    expect(s.seen.at(-1)).toEqual({ mentions: 3, notifications: 4 });
    s.poll.update({ roomId: null, hidden: true });
    expect(s.loaded.length).toBe(2);
  });

  it("a room change resets mentions to 0, cancels the timer and reloads with the new excludeRoom", async () => {
    const s = setup([ok(2, 0), ok(1, 0)]);
    s.poll.update({ roomId: "a", hidden: false });
    await flush();
    expect(s.timers.size).toBe(1);
    s.poll.update({ roomId: "b", hidden: false });
    expect(s.seen.at(-1)).toEqual({ mentions: 0, notifications: 0 });
    expect(s.timers.size).toBe(0);
    await flush();
    expect(s.loaded).toEqual(["a", "b"]);
    expect(s.seen.at(-1)).toEqual({ mentions: 1, notifications: 0 });
    expect(s.timers.size).toBe(1);
  });

  it("becoming hidden clears the polled notifications and reloads at once; becoming visible reloads", async () => {
    const s = setup([ok(0, 5), ok(0, 6), ok(0, 7)]);
    s.poll.update({ roomId: null, hidden: false });
    await flush();
    s.poll.update({ roomId: null, hidden: true });
    expect(s.seen.at(-1)).toEqual({ mentions: 0, notifications: null });
    await flush();
    expect(s.seen.at(-1)).toEqual({ mentions: 0, notifications: 6 });
    s.poll.update({ roomId: null, hidden: false });
    await flush();
    expect(s.loaded.length).toBe(3);
    expect(s.timers.size).toBe(1);
  });

  it("a failed or thrown load keeps the last summary and keeps polling", async () => {
    const s = setup([ok(2, 1), { ok: false, code: "internal" }, "throw", ok(0, 0)]);
    s.poll.update({ roomId: null, hidden: false });
    await flush();
    await s.fire();
    await s.fire();
    expect(s.seen).toEqual([{ mentions: 2, notifications: 1 }]);
    expect(s.timers.size).toBe(1);
    await s.fire();
    expect(s.seen.at(-1)).toEqual({ mentions: 0, notifications: 0 });
  });

  it("ignores a response from before a room or visibility change; dispose stops everything", async () => {
    const s = setup();
    s.poll.update({ roomId: "a", hidden: false });
    s.poll.update({ roomId: "b", hidden: false });
    s.resolvers[0](ok(9, 9));
    await flush();
    expect(s.seen).toEqual([]);
    s.resolvers[1](ok(1, 1));
    await flush();
    expect(s.seen).toEqual([{ mentions: 1, notifications: 1 }]);
    s.poll.dispose();
    expect(s.timers.size).toBe(0);
    s.poll.update({ roomId: "c", hidden: false });
    expect(s.loaded.length).toBe(2);
  });

  it("stops on an access error code", async () => {
    for (const code of [
      "unauthenticated",
      "forbidden",
      "member_deactivated",
      "org_maintenance",
      "org_required",
    ]) {
      const s = setup([{ ok: false, code }]);
      s.poll.update({ roomId: null, hidden: false });
      await flush();
      expect(s.timers.size).toBe(0);
      s.poll.update({ roomId: "a", hidden: false });
      expect(s.loaded.length).toBe(1);
    }
  });
});
