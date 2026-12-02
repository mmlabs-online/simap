import { describe, expect, it } from "vitest";
import { createUnreadTitlePoll, TITLE_POLL_MS, type TitleLoad } from "./unread-title-poll";

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

function setup(results: (TitleLoad | "throw")[] = []) {
  let nextId = 1;
  const timers = new Map<number, { fn: () => void; ms: number }>();
  const counts: number[] = [];
  const loaded: string[] = [];
  const resolvers: ((r: TitleLoad) => void)[] = [];
  let gone = 0;
  let i = 0;
  const poll = createUnreadTitlePoll({
    load: (id) => {
      loaded.push(id);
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
    onCount: (n) => counts.push(n),
    onGone: () => void gone++,
  });
  const fire = async () => {
    const [id, t] = [...timers.entries()][0];
    timers.delete(id);
    t.fn();
    await flush();
  };
  return { poll, timers, counts, loaded, resolvers, fire, gone: () => gone };
}

const off = (roomId: string | null) => ({ roomId, live: false, unread: null });

describe("createUnreadTitlePoll", () => {
  it("loads at once, then every 60 s", async () => {
    const s = setup([
      { ok: true, unread: 2 },
      { ok: true, unread: 3 },
    ]);
    s.poll.update(off("r1"));
    await flush();
    expect(s.loaded).toEqual(["r1"]);
    expect(s.counts).toEqual([2]);
    expect([...s.timers.values()].map((t) => t.ms)).toEqual([TITLE_POLL_MS]);
    await s.fire();
    expect(s.loaded).toEqual(["r1", "r1"]);
    expect(s.counts).toEqual([2, 3]);
  });

  it("repeated updates while polling do not load again", async () => {
    const s = setup([{ ok: true, unread: 1 }]);
    s.poll.update(off("r1"));
    s.poll.update(off("r1"));
    await flush();
    expect(s.loaded).toEqual(["r1"]);
  });

  it("makes no load and follows the published count while live", async () => {
    const s = setup();
    s.poll.update({ roomId: "r1", live: true, unread: 4 });
    s.poll.update({ roomId: "r1", live: true, unread: 0 });
    await flush();
    expect(s.loaded).toEqual([]);
    expect(s.timers.size).toBe(0);
    expect(s.counts).toEqual([4, 0]);
  });

  it("going live stops the poll timer", async () => {
    const s = setup([{ ok: true, unread: 1 }]);
    s.poll.update(off("r1"));
    await flush();
    s.poll.update({ roomId: "r1", live: true, unread: 5 });
    expect(s.timers.size).toBe(0);
  });

  it("live to poll on the same room keeps the last live count", async () => {
    const s = setup([{ ok: true, unread: 7 }]);
    s.poll.update({ roomId: "r1", live: true, unread: 5 });
    s.poll.update(off("r1"));
    expect(s.counts).toEqual([5]);
    await flush();
    expect(s.counts).toEqual([5, 7]);
  });

  it("a failed or throwing load keeps the last count and retries", async () => {
    const s = setup([
      { ok: true, unread: 2 },
      { ok: false, gone: false },
      "throw",
      { ok: true, unread: 3 },
    ]);
    s.poll.update(off("r1"));
    await flush();
    await s.fire();
    await s.fire();
    expect(s.counts).toEqual([2]);
    await s.fire();
    expect(s.counts).toEqual([2, 3]);
  });

  it("not found calls onGone and stops", async () => {
    const s = setup([{ ok: false, gone: true }]);
    s.poll.update(off("r1"));
    await flush();
    expect(s.gone()).toBe(1);
    expect(s.timers.size).toBe(0);
  });

  it("room null makes no load and shows 0", async () => {
    const s = setup();
    s.poll.update({ roomId: "r1", live: true, unread: 3 });
    s.poll.update(off(null));
    await flush();
    expect(s.loaded).toEqual([]);
    expect(s.counts).toEqual([3, 0]);
  });

  it("a room change resets the count and loads the new room", async () => {
    const s = setup([{ ok: true, unread: 9 }]);
    s.poll.update(off("r1"));
    await flush();
    s.poll.update(off("r2"));
    expect(s.counts).toEqual([9, 0]);
    expect(s.loaded).toEqual(["r1", "r2"]);
    expect(s.timers.size).toBe(0);
  });

  it("a late answer after a room change or dispose is dropped", async () => {
    const s = setup();
    s.poll.update(off("r1"));
    s.poll.update(off("r2"));
    s.resolvers[0]({ ok: true, unread: 8 });
    await flush();
    expect(s.counts).toEqual([]);
    expect(s.timers.size).toBe(0);
    s.poll.dispose();
    s.resolvers[1]({ ok: true, unread: 6 });
    await flush();
    expect(s.counts).toEqual([]);
    expect(s.timers.size).toBe(0);
  });
});
