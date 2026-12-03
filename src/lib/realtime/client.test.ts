import { describe, expect, it } from "vitest";
import { ApiAccessError } from "@/lib/api/fetch";
import { createRoomEventsClient, StreamUnavailableError, type EventsSink } from "./client";
import type { MemberSignalKind } from "./signal";

type Open = {
  signal: AbortSignal;
  sink: EventsSink;
  end: () => void;
  fail: (e?: unknown) => void;
};

function setup(random = () => 0) {
  let time = 0;
  let id = 0;
  let visible = true;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const opens: Open[] = [];
  const live: boolean[] = [];
  const signals: string[] = [];
  let readies = 0;
  const client = createRoomEventsClient({
    open: (signal, sink) =>
      new Promise<void>((resolve, reject) => {
        opens.push({ signal, sink, end: resolve, fail: (e = new Error("x")) => reject(e) });
      }),
    isVisible: () => visible,
    now: () => time,
    setTimer: (fn, ms) => {
      timers.set(++id, { at: time + ms, fn });
      return id;
    },
    clearTimer: (h) => void timers.delete(h as number),
    random,
    onLive: (l) => live.push(l),
    onSignal: (k) => signals.push(k),
    onReady: () => void readies++,
  });
  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return {
    client,
    opens,
    live,
    signals,
    readies: () => readies,
    flush,
    timers: () => [...timers.values()].map((t) => t.at - time),
    setVisible: (v: boolean) => void (visible = v),
    async advance(ms: number) {
      const end = time + ms;
      for (;;) {
        const next = [...timers.entries()]
          .filter(([, v]) => v.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        timers.delete(next[0]);
        time = next[1].at;
        next[1].fn();
        await flush();
      }
      time = end;
    },
    last: () => opens[opens.length - 1]!,
  };
}

describe("room events client", () => {
  it("is live only after ready; ready triggers a refetch every time", async () => {
    const t = setup();
    t.client.start();
    expect(t.opens).toHaveLength(1);
    expect(t.live).toEqual([]);
    t.last().sink.onReady();
    expect(t.live).toEqual([true]);
    expect(t.readies()).toBe(1);
    expect(t.client.state()).toBe("live");
    t.last().sink.onReady();
    expect(t.readies()).toBe(2);
    expect(t.live).toEqual([true]);
  });

  it("StreamUnavailableError stops for good: no timer, visibility ignored", async () => {
    const t = setup();
    t.client.start();
    t.last().sink.onReady();
    t.last().fail(new StreamUnavailableError());
    await t.flush();
    expect(t.live).toEqual([true, false]);
    expect(t.client.state()).toBe("stopped");
    expect(t.timers()).toEqual([]);
    t.setVisible(false);
    t.client.visibilityChanged();
    t.setVisible(true);
    t.client.visibilityChanged();
    t.client.start();
    await t.advance(60_000);
    expect(t.opens).toHaveLength(1);
  });

  it("503 (plain error) backs off", async () => {
    const t = setup();
    t.client.start();
    t.last().fail(new Error("events_503"));
    await t.flush();
    expect(t.client.state()).toBe("backoff");
    expect(t.timers()).toEqual([1000]);
  });

  it("dispatches signals by kind", () => {
    const t = setup();
    t.client.start();
    t.last().sink.onReady();
    t.last().sink.onSignal("presence");
    t.last().sink.onSignal("chat");
    expect(t.signals).toEqual(["presence", "chat"]);
  });

  it("a failed open backs off 1 s doubling to 30 s, with jitter added", async () => {
    const t = setup(() => 0.5);
    t.client.start();
    const delays: number[] = [];
    for (let i = 0; i < 7; i++) {
      t.last().fail();
      await t.flush();
      delays.push(t.timers()[0]!);
      await t.advance(t.timers()[0]!);
    }
    expect(delays).toEqual([1100, 2200, 4400, 8800, 17_600, 33_000, 33_000]);
    expect(t.opens).toHaveLength(8);
    expect(t.live).toEqual([]);
  });

  it("a drop while live reports down and reconnects with backoff; backoff resets after 60 s live", async () => {
    const t = setup();
    t.client.start();
    t.last().fail();
    await t.flush();
    await t.advance(1000);
    t.last().fail();
    await t.flush();
    expect(t.timers()).toEqual([2000]);
    await t.advance(2000);
    t.last().sink.onReady();
    await t.advance(30_000);
    t.last().sink.onBytes();
    await t.advance(30_000);
    t.last().sink.onBytes();
    await t.advance(1000);
    t.last().fail();
    await t.flush();
    expect(t.live).toEqual([true, false]);
    expect(t.timers()).toEqual([1000]);
  });

  it("a clean close after >= 10 s live reconnects at once; sooner uses backoff", async () => {
    const t = setup();
    t.client.start();
    t.last().sink.onReady();
    await t.advance(10_000);
    t.last().sink.onBytes();
    t.last().end();
    await t.flush();
    expect(t.opens).toHaveLength(2);
    expect(t.timers()).toEqual([]);
    t.last().sink.onReady();
    await t.advance(5000);
    t.last().end();
    await t.flush();
    expect(t.opens).toHaveLength(2);
    expect(t.timers()).toEqual([1000]);
  });

  it("60 s of silence aborts and reconnects; bytes keep it alive", async () => {
    const t = setup();
    t.client.start();
    t.last().sink.onReady();
    for (let i = 0; i < 3; i++) {
      await t.advance(25_000);
      t.last().sink.onBytes();
    }
    expect(t.client.state()).toBe("live");
    const first = t.last();
    await t.advance(60_000);
    expect(first.signal.aborted).toBe(true);
    expect(t.live).toEqual([true, false]);
    expect(t.client.state()).toBe("backoff");
    await t.advance(1000);
    expect(t.opens).toHaveLength(2);
  });

  it("hidden aborts and is not live; visible reconnects", async () => {
    const t = setup();
    t.client.start();
    t.last().sink.onReady();
    const first = t.last();
    t.setVisible(false);
    t.client.visibilityChanged();
    expect(first.signal.aborted).toBe(true);
    expect(t.live).toEqual([true, false]);
    expect(t.client.state()).toBe("hidden");
    expect(t.timers()).toEqual([]);
    first.fail(new DOMException("aborted", "AbortError"));
    await t.flush();
    expect(t.opens).toHaveLength(1);
    t.setVisible(true);
    t.client.visibilityChanged();
    expect(t.opens).toHaveLength(2);
    t.last().sink.onReady();
    expect(t.live).toEqual([true, false, true]);
    expect(t.readies()).toBe(2);
  });

  it("starting while hidden opens nothing until visible", () => {
    const t = setup();
    t.setVisible(false);
    t.client.start();
    expect(t.opens).toHaveLength(0);
    t.setVisible(true);
    t.client.visibilityChanged();
    expect(t.opens).toHaveLength(1);
  });

  it("hidden during backoff cancels the retry", async () => {
    const t = setup();
    t.client.start();
    t.last().fail();
    await t.flush();
    t.setVisible(false);
    t.client.visibilityChanged();
    expect(t.timers()).toEqual([]);
    await t.advance(60_000);
    expect(t.opens).toHaveLength(1);
  });

  it("ApiAccessError stops for good", async () => {
    const t = setup();
    t.client.start();
    t.last().fail(new ApiAccessError("forbidden"));
    await t.flush();
    expect(t.client.state()).toBe("stopped");
    expect(t.timers()).toEqual([]);
    t.client.visibilityChanged();
    await t.advance(60_000);
    expect(t.opens).toHaveLength(1);
  });

  it("dispose aborts, clears timers, and ignores late events", async () => {
    const t = setup();
    t.client.start();
    t.last().sink.onReady();
    const first = t.last();
    t.client.dispose();
    expect(first.signal.aborted).toBe(true);
    expect(t.timers()).toEqual([]);
    first.sink.onSignal("chat");
    first.sink.onReady();
    first.fail();
    await t.flush();
    expect(t.signals).toEqual([]);
    expect(t.readies()).toBe(1);
    expect(t.opens).toHaveLength(1);
    expect(t.timers()).toEqual([]);
  });

  it("a member-kind client closes while hidden and reopens on visible, forwarding notification", () => {
    let visible = true;
    const signals: string[] = [];
    const aborts: AbortSignal[] = [];
    let sink: EventsSink<MemberSignalKind> | null = null;
    const client = createRoomEventsClient<MemberSignalKind>({
      open: (signal, s) => {
        aborts.push(signal);
        sink = s;
        return new Promise<void>(() => {});
      },
      isVisible: () => visible,
      now: () => 0,
      setTimer: () => 1,
      clearTimer: () => {},
      random: () => 0,
      onLive: () => {},
      onSignal: (k) => signals.push(k),
      onReady: () => {},
    });
    client.start();
    sink!.onReady();
    sink!.onSignal("notification");
    expect(signals).toEqual(["notification"]);
    visible = false;
    client.visibilityChanged();
    expect(aborts[0]!.aborted).toBe(true);
    expect(client.state()).toBe("hidden");
    visible = true;
    client.visibilityChanged();
    expect(aborts).toHaveLength(2);
  });
});
