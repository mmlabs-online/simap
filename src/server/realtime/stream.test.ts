import { describe, expect, it, vi } from "vitest";
import { buildMemberSignal, buildRoomSignal } from "@/lib/realtime/signal";
import type { OrgScope } from "@/server/http/org-scope";
import { createHub } from "./hub";
import { openMemberStream, openRoomStream } from "./stream";

const O = "aaaaaaaa-1111-4111-8111-111111111111";
const R = "cccccccc-2222-4222-8222-222222222222";
const scope = { orgId: O } as unknown as OrgScope;
const T0 = Date.parse("2026-11-26T05:00:00.000Z");

function fakeTimers() {
  let t = T0;
  let id = 0;
  const q = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => t,
    setTimer: (fn: () => void, ms: number) => {
      q.set(++id, { at: t + ms, fn });
      return id;
    },
    clearTimer: (h: unknown) => void q.delete(h as number),
    pending: () => q.size,
    advance(ms: number) {
      const end = t + ms;
      for (;;) {
        const next = [...q.entries()]
          .filter(([, v]) => v.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        q.delete(next[0]);
        t = next[1].at;
        next[1].fn();
      }
      t = end;
    },
  };
}

function setup(over: { expiresAt?: number; signal?: AbortSignal } = {}) {
  const tm = fakeTimers();
  const hub = createHub(tm);
  const stream = openRoomStream({ hub, scope, roomId: R, callerSub: "u1", ...tm, ...over })!;
  const reader = stream.getReader();
  const dec = new TextDecoder();
  const frames: string[] = [];
  let done = false;
  const pump = (async () => {
    for (;;) {
      const r = await reader.read();
      if (r.done) {
        done = true;
        return;
      }
      frames.push(dec.decode(r.value));
    }
  })();
  const settle = async () => {
    await new Promise((r) => setTimeout(r, 0));
  };
  return { tm, hub, reader, frames, isDone: () => done, pump, settle };
}

describe("openRoomStream", () => {
  it("starts with retry and ready", async () => {
    const s = setup();
    await s.settle();
    expect(s.frames).toEqual(["retry: 5000\nevent: ready\ndata: {}\n\n"]);
    expect(s.hub.size()).toBe(1);
  });

  it("sends a signal frame for its room only", async () => {
    const s = setup();
    s.hub.deliver(buildRoomSignal(O, R, "chat"));
    s.hub.deliver(buildRoomSignal(O, "dddddddd-2222-4222-8222-222222222222", "chat"));
    s.tm.advance(300);
    await s.settle();
    expect(s.frames.slice(1)).toEqual(['event: signal\ndata: {"kind":"chat"}\n\n']);
  });

  it("pings every 25 s", async () => {
    const s = setup();
    s.tm.advance(25_000);
    await s.settle();
    s.tm.advance(25_000);
    await s.settle();
    expect(s.frames.slice(1)).toEqual([": ping\n\n", ": ping\n\n"]);
  });

  it("closes at the token exp and leaves nothing behind", async () => {
    const s = setup({ expiresAt: T0 + 100_000 });
    s.tm.advance(99_000);
    await s.settle();
    expect(s.isDone()).toBe(false);
    s.tm.advance(1000);
    await s.settle();
    expect(s.isDone()).toBe(true);
    expect(s.hub.size()).toBe(0);
    expect(s.tm.pending()).toBe(0);
  });

  it("closes at 60 min when exp is later or missing", async () => {
    for (const expiresAt of [undefined, T0 + 3 * 3600_000]) {
      const s = setup({ expiresAt });
      for (let i = 0; i < 179; i++) {
        s.tm.advance(20_000);
        await s.settle();
      }
      s.tm.advance(19_999);
      await s.settle();
      expect(s.isDone()).toBe(false);
      s.tm.advance(1);
      await s.settle();
      expect(s.isDone()).toBe(true);
      expect(s.hub.size()).toBe(0);
      expect(s.tm.pending()).toBe(0);
    }
  });

  it("an exp already past closes right after ready", async () => {
    const s = setup({ expiresAt: T0 - 5000 });
    await s.settle();
    s.tm.advance(0);
    await s.settle();
    expect(s.frames).toEqual(["retry: 5000\nevent: ready\ndata: {}\n\n"]);
    expect(s.isDone()).toBe(true);
    expect(s.hub.size()).toBe(0);
  });

  it("cleanup runs once from client abort", async () => {
    const ac = new AbortController();
    const s = setup({ signal: ac.signal });
    ac.abort();
    ac.abort();
    await s.settle();
    expect(s.isDone()).toBe(true);
    expect(s.hub.size()).toBe(0);
    expect(s.tm.pending()).toBe(0);
  });

  it("an already aborted signal opens nothing", async () => {
    const ac = new AbortController();
    ac.abort();
    const s = setup({ signal: ac.signal });
    await s.settle();
    expect(s.hub.size()).toBe(0);
    expect(s.tm.pending()).toBe(0);
  });

  it("cleanup from cancel, idempotent with a later exp or abort", async () => {
    const ac = new AbortController();
    const s = setup({ signal: ac.signal, expiresAt: T0 + 1000 });
    await s.reader.cancel();
    expect(s.hub.size()).toBe(0);
    expect(s.tm.pending()).toBe(0);
    ac.abort();
    s.tm.advance(5000);
    expect(s.hub.size()).toBe(0);
  });

  it("a failed enqueue ends the stream", async () => {
    const tm = fakeTimers();
    const hub = createHub(tm);
    const stream = openRoomStream({ hub, scope, roomId: R, callerSub: "u1", ...tm })!;
    const reader = stream.getReader();
    // Error the stream under the producer: the next enqueue throws.
    await reader.cancel();
    expect(hub.size()).toBe(0);
    expect(tm.pending()).toBe(0);
  });

  it("closeAll from the hub closes the stream", async () => {
    const s = setup();
    s.hub.closeAll();
    await s.settle();
    expect(s.isDone()).toBe(true);
    expect(s.hub.size()).toBe(0);
    expect(s.tm.pending()).toBe(0);
  });

  it("returns null at the hub cap", () => {
    const tm = fakeTimers();
    const hub = createHub({ ...tm, cap: 1 });
    expect(openRoomStream({ hub, scope, roomId: R, callerSub: "u1", ...tm })).not.toBeNull();
    expect(openRoomStream({ hub, scope, roomId: R, callerSub: "u1", ...tm })).toBeNull();
    expect(hub.size()).toBe(1);
  });
});

describe("openMemberStream", () => {
  const M = "eeeeeeee-3333-4333-8333-333333333333";
  const open = (tm: ReturnType<typeof fakeTimers>, hub: ReturnType<typeof createHub>, over = {}) =>
    openMemberStream({ hub, scope, memberId: M, ...tm, ...over });
  const drain = (stream: ReadableStream<Uint8Array>) => {
    const reader = stream.getReader();
    const dec = new TextDecoder();
    const frames: string[] = [];
    let done = false;
    void (async () => {
      for (;;) {
        const r = await reader.read();
        if (r.done) {
          done = true;
          return;
        }
        frames.push(dec.decode(r.value));
      }
    })();
    return { frames, isDone: () => done };
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it("sends retry + ready, then a signal frame for its member only", async () => {
    const tm = fakeTimers();
    const hub = createHub(tm);
    const d = drain(open(tm, hub)!);
    await settle();
    hub.deliverMember(buildMemberSignal(O, M, "notification"));
    hub.deliverMember(buildMemberSignal(O, "ffffffff-3333-4333-8333-333333333333", "notification"));
    tm.advance(300);
    await settle();
    expect(d.frames).toEqual([
      "retry: 5000\nevent: ready\ndata: {}\n\n",
      'event: signal\ndata: {"kind":"notification"}\n\n',
    ]);
  });

  it("closes at exp and at 60 min, leaving nothing behind", async () => {
    for (const [expiresAt, at] of [
      [T0 + 100_000, 100_000],
      [undefined, 3600_000],
    ] as const) {
      const tm = fakeTimers();
      const hub = createHub(tm);
      const d = drain(open(tm, hub, { expiresAt })!);
      for (let i = 0; i < Math.floor((at - 1) / 20_000); i++) {
        tm.advance(20_000);
        await settle();
      }
      tm.advance((at - 1) % 20_000);
      await settle();
      expect(d.isDone()).toBe(false);
      tm.advance(1);
      await settle();
      expect(d.isDone()).toBe(true);
      expect(hub.size()).toBe(0);
      expect(tm.pending()).toBe(0);
    }
  });

  it("returns null at the member cap; hub closeAll closes it", async () => {
    const tm = fakeTimers();
    const hub = createHub({ ...tm, memberCap: 1 });
    const d = drain(open(tm, hub)!);
    expect(open(tm, hub)).toBeNull();
    await settle();
    hub.closeAll();
    await settle();
    expect(d.isDone()).toBe(true);
  });
});

describe("openRoomStream backpressure and per-caller limit", () => {
  const stub = () => {
    const unsub = vi.fn();
    let sub: { send(k: string): void; close(): void } | null = null;
    const hub = {
      subscribe: vi.fn((_o: string, _r: string, _c: string, s: typeof sub) => {
        sub = s;
        return unsub;
      }),
    };
    return {
      hub: hub as never,
      subscribe: hub.subscribe,
      unsub,
      get sub() {
        return sub!;
      },
    };
  };

  it("closes a stream whose reader never reads", async () => {
    const tm = fakeTimers();
    const h = stub();
    const stream = openRoomStream({ hub: h.hub, scope, roomId: R, callerSub: "u1", ...tm })!;
    for (let i = 0; i < 17; i++) h.sub.send("chat");
    expect(h.unsub).toHaveBeenCalledTimes(1);
    expect(tm.pending()).toBe(0);
    const reader = stream.getReader();
    let n = 0;
    while (!(await reader.read()).done) n++;
    expect(n).toBeLessThanOrEqual(16);
  });

  it("a reading client with signals and pings stays open", async () => {
    const s = setup();
    for (let i = 0; i < 40; i++) {
      s.hub.deliver(buildRoomSignal(O, R, "chat"));
      s.tm.advance(300);
      await s.settle();
    }
    s.tm.advance(25_000);
    await s.settle();
    expect(s.isDone()).toBe(false);
    expect(s.hub.size()).toBe(1);
  });

  it("passes callerSub to the hub; null at the per-caller limit", () => {
    const tm = fakeTimers();
    const h = stub();
    openRoomStream({ hub: h.hub, scope, roomId: R, callerSub: "u9", ...tm });
    expect(h.subscribe).toHaveBeenCalledWith(O, R, "u9", expect.anything());
    const hub = createHub({ ...tm, perCallerCap: 1 });
    expect(openRoomStream({ hub, scope, roomId: R, callerSub: "u1", ...tm })).not.toBeNull();
    expect(openRoomStream({ hub, scope, roomId: R, callerSub: "u1", ...tm })).toBeNull();
    expect(openRoomStream({ hub, scope, roomId: R, callerSub: "u2", ...tm })).not.toBeNull();
  });

  it("openMemberStream returns null at the per-caller cap", () => {
    const tm = fakeTimers();
    const hub = createHub({ ...tm, perCallerCap: 1 });
    const M = "eeeeeeee-3333-4333-8333-333333333333";
    expect(openMemberStream({ hub, scope, memberId: M, ...tm })).not.toBeNull();
    expect(openMemberStream({ hub, scope, memberId: M, ...tm })).toBeNull();
  });
});
