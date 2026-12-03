import { describe, expect, it, vi } from "vitest";
import { createListener, type ListenClient } from "./listener";

function fakeTimers() {
  let t = 0;
  let id = 0;
  const q = new Map<number, { at: number; fn: () => void }>();
  return {
    setTimer: (fn: () => void, ms: number) => {
      q.set(++id, { at: t + ms, fn });
      return id;
    },
    clearTimer: (h: unknown) => void q.delete(h as number),
    pending: () => q.size,
    nextDelay: () => Math.min(...[...q.values()].map((v) => v.at - t)),
    async advance(ms: number) {
      const end = t + ms;
      for (;;) {
        const next = [...q.entries()]
          .filter(([, v]) => v.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        q.delete(next[0]);
        t = next[1].at;
        next[1].fn();
        await flush();
      }
      t = end;
    },
  };
}
const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

type Fake = ListenClient & {
  handlers: Record<string, (...a: any[]) => void>;
  queries: string[];
  ended: number;
  hang: boolean;
};
const makeClient = (): Fake => {
  const c: Fake = {
    handlers: {},
    queries: [],
    ended: 0,
    hang: false,
    query: async (text) => {
      c.queries.push(text);
      if (c.hang && text === "select 1") await new Promise(() => {});
    },
    on: (ev, fn) => void (c.handlers[ev] = fn),
    end: async () => void c.ended++,
  };
  return c;
};

function setup() {
  const tm = fakeTimers();
  const clients: Fake[] = [];
  let failConnect = 0;
  const connect = vi.fn(async () => {
    if (failConnect > 0) {
      failConnect--;
      throw new Error("down");
    }
    const c = makeClient();
    clients.push(c);
    return c;
  });
  const hub = { deliver: vi.fn(), deliverMember: vi.fn(), closeAll: vi.fn() };
  const log = vi.fn();
  const listener = createListener({ connect, hub, ...tm, random: () => 0, log });
  return { tm, clients, connect, hub, log, listener, failNext: (n: number) => (failConnect = n) };
}

describe("listener", () => {
  it("connects nothing until used, then one client LISTENs once", async () => {
    const s = setup();
    expect(s.connect).not.toHaveBeenCalled();
    expect(await s.listener.ensureUp(3000)).toBe(true);
    expect(await s.listener.ensureUp(3000)).toBe(true);
    expect(s.connect).toHaveBeenCalledTimes(1);
    expect(s.clients[0]!.queries).toEqual([
      "LISTEN simap_room_events",
      "LISTEN simap_member_events",
    ]);
  });

  it("forwards notifications of its channel to the hub", async () => {
    const s = setup();
    await s.listener.ensureUp(3000);
    s.clients[0]!.handlers.notification!({ channel: "simap_room_events", payload: "p" });
    s.clients[0]!.handlers.notification!({ channel: "other", payload: "q" });
    expect(s.hub.deliver.mock.calls).toEqual([["p"]]);
  });

  it("routes the member channel to deliverMember and the room channel to deliver", async () => {
    const s = setup();
    await s.listener.ensureUp(3000);
    const h = s.clients[0]!.handlers;
    h.notification!({ channel: "simap_member_events", payload: "m" });
    h.notification!({ channel: "simap_room_events", payload: "r" });
    h.notification!({ channel: "other", payload: "x" });
    expect(s.hub.deliverMember.mock.calls).toEqual([["m"]]);
    expect(s.hub.deliver.mock.calls).toEqual([["r"]]);
  });

  it("a failing second LISTEN leaves the listener down, closes all, reconnects and LISTENs both again", async () => {
    const s = setup();
    const bad = makeClient();
    bad.query = async (text) => {
      bad.queries.push(text);
      if (text === "LISTEN simap_member_events") throw new Error("nope");
    };
    s.connect.mockImplementationOnce(async () => bad);
    const up = s.listener.ensureUp(10);
    await flush();
    await s.tm.advance(10);
    expect(await up).toBe(false);
    expect(s.hub.closeAll).toHaveBeenCalledTimes(1);
    expect(s.listener.isUp()).toBe(false);
    await s.tm.advance(1100);
    expect(s.listener.isUp()).toBe(true);
    expect(s.clients[0]!.queries).toEqual([
      "LISTEN simap_room_events",
      "LISTEN simap_member_events",
    ]);
  });

  it("error / end close all streams and reconnect after 1 s, then 2 s, doubling up to 30 s, LISTEN again", async () => {
    const s = setup();
    await s.listener.ensureUp(3000);
    s.clients[0]!.handlers.error!(new Error("x"));
    expect(s.hub.closeAll).toHaveBeenCalledTimes(1);
    expect(s.clients[0]!.ended).toBe(1);
    expect(s.listener.isUp()).toBe(false);
    s.failNext(10);
    await s.tm.advance(999);
    expect(s.connect).toHaveBeenCalledTimes(1);
    await s.tm.advance(1);
    expect(s.connect).toHaveBeenCalledTimes(2);
    const delays: number[] = [];
    for (let i = 0; i < 7; i++) {
      delays.push(s.tm.nextDelay());
      await s.tm.advance(s.tm.nextDelay());
    }
    expect(delays).toEqual([2000, 4000, 8000, 16000, 30000, 30000, 30000]);
    s.failNext(0);
    await s.tm.advance(30000);
    expect(s.listener.isUp()).toBe(true);
    expect(s.clients[1]!.queries).toEqual([
      "LISTEN simap_room_events",
      "LISTEN simap_member_events",
    ]);
    // a second drop starts at 1 s again
    s.clients[1]!.handlers.end!();
    expect(s.tm.nextDelay()).toBe(1000);
    expect(s.hub.closeAll).toHaveBeenCalledTimes(2);
  });

  it("jitter is added, never subtracted", async () => {
    const tm = fakeTimers();
    const c = makeClient();
    const l = createListener({
      connect: async () => c,
      hub: { deliver() {}, deliverMember() {}, closeAll() {} },
      ...tm,
      random: () => 0.5,
      log: () => {},
    });
    await l.ensureUp(1000);
    c.handlers.error!();
    expect(tm.nextDelay()).toBe(1100);
  });

  it("a stale client's events are ignored after a reconnect", async () => {
    const s = setup();
    await s.listener.ensureUp(3000);
    s.clients[0]!.handlers.error!();
    await s.tm.advance(1000);
    s.hub.closeAll.mockClear();
    s.clients[0]!.handlers.end!();
    expect(s.hub.closeAll).not.toHaveBeenCalled();
    expect(s.listener.isUp()).toBe(true);
  });

  it("a ping that times out reconnects; a healthy ping keeps the connection", async () => {
    const s = setup();
    await s.listener.ensureUp(3000);
    await s.tm.advance(60_000);
    expect(s.clients[0]!.queries).toEqual([
      "LISTEN simap_room_events",
      "LISTEN simap_member_events",
      "select 1",
    ]);
    expect(s.listener.isUp()).toBe(true);
    s.clients[0]!.hang = true;
    await s.tm.advance(60_000);
    expect(s.listener.isUp()).toBe(true);
    await s.tm.advance(5000);
    expect(s.listener.isUp()).toBe(false);
    expect(s.hub.closeAll).toHaveBeenCalledTimes(1);
    expect(s.clients[0]!.ended).toBe(1);
    await s.tm.advance(1000);
    expect(s.listener.isUp()).toBe(true);
    expect(s.clients).toHaveLength(2);
  });

  it("ensureUp is false while down and after its timeout", async () => {
    const s = setup();
    s.failNext(5);
    const p = s.listener.ensureUp(3000);
    await flush();
    await s.tm.advance(3000);
    expect(await p).toBe(false);
    expect(s.listener.isUp()).toBe(false);
  });

  it("ensureUp resolves true when the retry succeeds within the timeout", async () => {
    const s = setup();
    s.failNext(1);
    const p = s.listener.ensureUp(3000);
    await flush();
    await s.tm.advance(1000);
    expect(await p).toBe(true);
  });

  it("logs event names only, never payloads", async () => {
    const s = setup();
    await s.listener.ensureUp(3000);
    s.clients[0]!.handlers.notification!({
      channel: "simap_room_events",
      payload: "SECRET-PAYLOAD",
    });
    s.clients[0]!.handlers.error!(new Error("SECRET-ERROR"));
    expect(JSON.stringify(s.log.mock.calls)).not.toMatch(/SECRET/);
    expect(s.log.mock.calls.every(([e]) => Object.keys(e).join() === "event")).toBe(true);
  });
});
