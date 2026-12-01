import { describe, expect, it, vi } from "vitest";
import { buildRoomSignal } from "@/lib/realtime/signal";
import { createHub, type Subscriber } from "./hub";

const O1 = "aaaaaaaa-1111-4111-8111-111111111111";
const O2 = "bbbbbbbb-1111-4111-8111-111111111111";
const R1 = "cccccccc-2222-4222-8222-222222222222";
const R2 = "dddddddd-2222-4222-8222-222222222222";

/** Manual timers: `advance(ms)` fires due callbacks in order. */
function fakeTimers(start = Date.parse("2026-11-26T05:00:00.000Z")) {
  let t = start;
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

const sub = (): Subscriber & { sent: string[] } => {
  const sent: string[] = [];
  return { sent, send: (k) => void sent.push(k), close: vi.fn() };
};
const setup = (cap?: number) => {
  const tm = fakeTimers();
  return { tm, hub: createHub({ ...tm, ...(cap !== undefined && { cap }) }) };
};

describe("hub", () => {
  it("subscribe / unsubscribe: size back to 0, unsubscribe idempotent, no timers left", () => {
    const { hub, tm } = setup();
    const a = sub();
    const off = hub.subscribe(O1, R1, a)!;
    const off2 = hub.subscribe(O1, R1, sub())!;
    expect(hub.size()).toBe(2);
    hub.deliver(buildRoomSignal(O1, R1, "chat"));
    off();
    off();
    expect(hub.size()).toBe(1);
    off2();
    expect(hub.size()).toBe(0);
    tm.advance(1000);
    expect(a.sent).toEqual([]);
    expect(tm.pending()).toBe(0);
  });

  it("delivers only to the same org and room; malformed payloads are dropped", () => {
    const { hub, tm } = setup();
    const mine = sub();
    const otherRoom = sub();
    const otherOrg = sub();
    hub.subscribe(O1, R1, mine);
    hub.subscribe(O1, R2, otherRoom);
    hub.subscribe(O2, R1, otherOrg);
    hub.deliver(buildRoomSignal(O1, R1, "presence"));
    hub.deliver("not json");
    hub.deliver(JSON.stringify({ org: O1, room: R1, kind: "chat", extra: 1 }));
    tm.advance(300);
    expect(mine.sent).toEqual(["presence"]);
    expect(otherRoom.sent).toEqual([]);
    expect(otherOrg.sent).toEqual([]);
  });

  it("a burst of 10 signals within 250 ms sends one per kind per subscriber", () => {
    const { hub, tm } = setup();
    const a = sub();
    const b = sub();
    hub.subscribe(O1, R1, a);
    hub.subscribe(O1, R1, b);
    for (let i = 0; i < 5; i++) {
      hub.deliver(buildRoomSignal(O1, R1, "presence"));
      hub.deliver(buildRoomSignal(O1, R1, "chat"));
      tm.advance(10);
    }
    expect(a.sent).toEqual([]);
    tm.advance(300);
    expect(a.sent.sort()).toEqual(["chat", "presence"]);
    expect(b.sent.sort()).toEqual(["chat", "presence"]);
    hub.deliver(buildRoomSignal(O1, R1, "chat"));
    tm.advance(300);
    expect(a.sent).toHaveLength(3);
  });

  it("the 501st subscribe returns null", () => {
    const { hub } = setup(500);
    for (let i = 0; i < 500; i++) expect(hub.subscribe(O1, R1, sub())).not.toBeNull();
    expect(hub.subscribe(O1, R1, sub())).toBeNull();
    expect(hub.size()).toBe(500);
  });

  it("midnight boundary signal sends presence to every subscriber and re-arms; no timer when empty", () => {
    const { hub, tm } = setup();
    expect(tm.pending()).toBe(0);
    const a = sub();
    const b = sub();
    const offA = hub.subscribe(O1, R1, a)!;
    hub.subscribe(O2, R2, b);
    expect(tm.pending()).toBe(1);
    tm.advance(12 * 3600_000 - 1000);
    expect(a.sent).toEqual([]);
    tm.advance(1000 + 300);
    expect(a.sent).toEqual(["presence"]);
    expect(b.sent).toEqual(["presence"]);
    tm.advance(24 * 3600_000);
    expect(a.sent).toEqual(["presence", "presence"]);
    offA();
    hub.closeAll();
    expect(tm.pending()).toBe(0);
  });

  it("closeAll closes every subscriber and empties the hub", () => {
    const { hub, tm } = setup();
    const a = sub();
    const b = sub();
    hub.subscribe(O1, R1, a);
    hub.subscribe(O2, R2, b);
    hub.deliver(buildRoomSignal(O1, R1, "chat"));
    hub.closeAll();
    expect(a.close).toHaveBeenCalledTimes(1);
    expect(b.close).toHaveBeenCalledTimes(1);
    expect(hub.size()).toBe(0);
    expect(tm.pending()).toBe(0);
    tm.advance(1000);
    expect(a.sent).toEqual([]);
  });

  it("a throwing subscriber does not stop the others", () => {
    const { hub, tm } = setup();
    const good = sub();
    hub.subscribe(O1, R1, {
      send: () => {
        throw new Error("x");
      },
      close: () => {},
    });
    hub.subscribe(O1, R1, good);
    hub.deliver(buildRoomSignal(O1, R1, "chat"));
    tm.advance(300);
    expect(good.sent).toEqual(["chat"]);
  });
});
