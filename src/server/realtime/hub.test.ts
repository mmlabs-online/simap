import { describe, expect, it, vi } from "vitest";
import { buildMemberSignal, buildRoomSignal } from "@/lib/realtime/signal";
import { createHub, type MemberSubscriber, type Subscriber } from "./hub";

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
const setup = (cap?: number, memberCap?: number) => {
  const tm = fakeTimers();
  return {
    tm,
    hub: createHub({
      ...tm,
      ...(cap !== undefined && { cap }),
      ...(memberCap !== undefined && { memberCap }),
    }),
  };
};
const msub = (): MemberSubscriber & { sent: string[] } => {
  const sent: string[] = [];
  return { sent, send: (k) => void sent.push(k), close: vi.fn() };
};
const M1 = "eeeeeeee-3333-4333-8333-333333333333";
const M2 = "ffffffff-3333-4333-8333-333333333333";

describe("hub deliverLocal", () => {
  it("reaches every subscriber of org:room, once per 250 ms window, and again after the flush", () => {
    const { hub, tm } = setup();
    const a = sub();
    const b = sub();
    hub.subscribe(O1, R1, "u1", a);
    hub.subscribe(O1, R1, "u2", b);
    hub.deliverLocal(O1, R1, "positions");
    hub.deliverLocal(O1, R1, "positions");
    hub.deliverLocal(O1, R1, "positions");
    expect(a.sent).toEqual([]);
    tm.advance(250);
    expect(a.sent).toEqual(["positions"]);
    expect(b.sent).toEqual(["positions"]);
    hub.deliverLocal(O1, R1, "positions");
    tm.advance(250);
    expect(a.sent).toEqual(["positions", "positions"]);
  });

  it("merges per kind", () => {
    const { hub, tm } = setup();
    const a = sub();
    hub.subscribe(O1, R1, "u1", a);
    hub.deliverLocal(O1, R1, "positions");
    hub.deliver(buildRoomSignal(O1, R1, "presence"));
    hub.deliverLocal(O1, R1, "positions");
    tm.advance(250);
    expect([...a.sent].sort()).toEqual(["positions", "presence"]);
  });

  it("other room and other org get nothing; no subscribers arms no timer", () => {
    const { hub, tm } = setup();
    const a = sub();
    const b = sub();
    const c = sub();
    hub.subscribe(O1, R2, "u1", a);
    hub.subscribe(O2, R1, "u1", b);
    hub.subscribe(O1, R1, "u1", c);
    hub.deliverLocal(O1, R1, "positions");
    tm.advance(1000);
    expect(a.sent).toEqual([]);
    expect(b.sent).toEqual([]);
    expect(c.sent).toEqual(["positions"]);
    const empty = setup();
    empty.hub.deliverLocal(O1, R1, "positions");
    expect(empty.tm.pending()).toBe(0);
  });

  it("a throwing subscriber does not stop the others; callerStreams is unchanged", () => {
    const { hub, tm } = setup();
    const bad: Subscriber = {
      send: () => {
        throw new Error("x");
      },
      close: vi.fn(),
    };
    const ok = sub();
    hub.subscribe(O1, R1, "u1", bad);
    hub.subscribe(O1, R1, "u2", ok);
    hub.deliverLocal(O1, R1, "positions");
    tm.advance(250);
    expect(ok.sent).toEqual(["positions"]);
    expect(hub.callerStreams(O1, R1, "u1")).toEqual({ open: true, closedAt: null });
  });
});

describe("hub", () => {
  it("subscribe / unsubscribe: size back to 0, unsubscribe idempotent, no timers left", () => {
    const { hub, tm } = setup();
    const a = sub();
    const off = hub.subscribe(O1, R1, "u1", a)!;
    const off2 = hub.subscribe(O1, R1, "u1", sub())!;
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
    hub.subscribe(O1, R1, "u1", mine);
    hub.subscribe(O1, R2, "u1", otherRoom);
    hub.subscribe(O2, R1, "u1", otherOrg);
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
    hub.subscribe(O1, R1, "u1", a);
    hub.subscribe(O1, R1, "u1", b);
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
    for (let i = 0; i < 500; i++) expect(hub.subscribe(O1, R1, `u${i}`, sub())).not.toBeNull();
    expect(hub.subscribe(O1, R1, "u-extra", sub())).toBeNull();
    expect(hub.size()).toBe(500);
  });

  it("midnight boundary signal sends presence to every subscriber and re-arms; no timer when empty", () => {
    const { hub, tm } = setup();
    expect(tm.pending()).toBe(0);
    const a = sub();
    const b = sub();
    const offA = hub.subscribe(O1, R1, "u1", a)!;
    hub.subscribe(O2, R2, "u1", b);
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
    hub.subscribe(O1, R1, "u1", a);
    hub.subscribe(O2, R2, "u1", b);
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
    hub.subscribe(O1, R1, "u1", {
      send: () => {
        throw new Error("x");
      },
      close: () => {},
    });
    hub.subscribe(O1, R1, "u1", good);
    hub.deliver(buildRoomSignal(O1, R1, "chat"));
    tm.advance(300);
    expect(good.sent).toEqual(["chat"]);
  });

  describe("member signals", () => {
    it("member signal reaches only that member's subscribers", () => {
      const { hub, tm } = setup();
      const a = msub();
      const b = msub();
      hub.subscribeMember(O1, M1, a);
      hub.subscribeMember(O1, M2, b);
      hub.deliverMember(buildMemberSignal(O1, M1, "notification"));
      tm.advance(300);
      expect(a.sent).toEqual(["notification"]);
      expect(b.sent).toEqual([]);
    });

    it("same member id in another org gets nothing; malformed payload dropped", () => {
      const { hub, tm } = setup();
      const a = msub();
      hub.subscribeMember(O2, M1, a);
      hub.deliverMember(buildMemberSignal(O1, M1, "notification"));
      hub.deliverMember("nope");
      hub.deliverMember(JSON.stringify({ org: O2, member: M1, kind: "presence" }));
      tm.advance(300);
      expect(a.sent).toEqual([]);
    });

    it("key spaces are separate", () => {
      const { hub, tm } = setup();
      const m = msub();
      const r = sub();
      hub.subscribeMember(O1, M1, m);
      hub.subscribe(O1, M1, "u1", r);
      hub.deliverMember(buildRoomSignal(O1, R1, "chat"));
      hub.deliver(buildMemberSignal(O1, M1, "notification"));
      tm.advance(300);
      expect(m.sent).toEqual([]);
      expect(r.sent).toEqual([]);
      hub.deliverMember(buildMemberSignal(O1, M1, "notification"));
      tm.advance(300);
      expect(m.sent).toEqual(["notification"]);
      expect(r.sent).toEqual([]);
    });

    it("a burst within 250 ms sends one per subscriber", () => {
      const { hub, tm } = setup();
      const a = msub();
      hub.subscribeMember(O1, M1, a);
      for (let i = 0; i < 5; i++) hub.deliverMember(buildMemberSignal(O1, M1, "notification"));
      tm.advance(300);
      expect(a.sent).toEqual(["notification"]);
    });

    it("room and member caps are separate", () => {
      const { hub } = setup(2, 1);
      expect(hub.subscribe(O1, R1, "u1", sub())).not.toBeNull();
      expect(hub.subscribe(O1, R1, "u1", sub())).not.toBeNull();
      expect(hub.subscribe(O1, R1, "u1", sub())).toBeNull();
      const off = hub.subscribeMember(O1, M1, msub());
      expect(off).not.toBeNull();
      expect(hub.subscribeMember(O1, M2, msub())).toBeNull();
      off!();
      expect(hub.subscribeMember(O1, M2, msub())).not.toBeNull();
      const d = setup();
      for (let i = 0; i < 500; i++)
        expect(d.hub.subscribeMember(O1, `m${i}`, msub())).not.toBeNull();
      expect(d.hub.subscribeMember(O1, "m-extra", msub())).toBeNull();
      expect(d.hub.subscribe(O1, R1, "u1", sub())).not.toBeNull();
    });

    it("midnight: member-only subscribers arm no timer; presence goes to room subscribers only", () => {
      const { hub, tm } = setup();
      const m = msub();
      const off = hub.subscribeMember(O1, M1, m)!;
      expect(tm.pending()).toBe(0);
      const r = sub();
      hub.subscribe(O1, R1, "u1", r);
      tm.advance(12 * 3600_000 + 300);
      expect(r.sent).toEqual(["presence"]);
      expect(m.sent).toEqual([]);
      off();
      off();
      hub.closeAll();
      expect(tm.pending()).toBe(0);
    });

    it("closeAll closes member and room subscribers and size() is 0", () => {
      const { hub } = setup();
      const m = msub();
      const r = sub();
      hub.subscribeMember(O1, M1, m);
      hub.subscribe(O1, R1, "u1", r);
      expect(hub.size()).toBe(2);
      hub.closeAll();
      expect(m.close).toHaveBeenCalledTimes(1);
      expect(r.close).toHaveBeenCalledTimes(1);
      expect(hub.size()).toBe(0);
    });
  });

  describe("per-caller cap", () => {
    const setupCaller = (perCallerCap = 2, cap?: number) => {
      const tm = fakeTimers();
      return { tm, hub: createHub({ ...tm, perCallerCap, ...(cap !== undefined && { cap }) }) };
    };

    it("member per-caller cap", () => {
      const { hub } = setupCaller();
      expect(hub.subscribeMember(O1, M1, msub())).not.toBeNull();
      expect(hub.subscribeMember(O1, M1, msub())).not.toBeNull();
      expect(hub.subscribeMember(O1, M1, msub())).toBeNull();
      expect(hub.size()).toBe(2);
      expect(hub.subscribeMember(O1, M2, msub())).not.toBeNull();
      expect(hub.subscribeMember(O2, M1, msub())).not.toBeNull();
      expect(hub.size()).toBe(4);
    });

    it("room per-caller cap", () => {
      const { hub } = setupCaller();
      expect(hub.subscribe(O1, R1, "u1", sub())).not.toBeNull();
      expect(hub.subscribe(O1, R1, "u1", sub())).not.toBeNull();
      expect(hub.subscribe(O1, R1, "u1", sub())).toBeNull();
      expect(hub.subscribe(O1, R1, "u2", sub())).not.toBeNull();
      expect(hub.subscribe(O1, R2, "u1", sub())).not.toBeNull();
      expect(hub.subscribe(O2, R1, "u1", sub())).not.toBeNull();
    });

    it("unsubscribe frees the per-caller slot, twice frees only one", () => {
      const { hub } = setupCaller();
      const off = hub.subscribe(O1, R1, "u1", sub())!;
      hub.subscribe(O1, R1, "u1", sub());
      off();
      off();
      expect(hub.subscribe(O1, R1, "u1", sub())).not.toBeNull();
      expect(hub.subscribe(O1, R1, "u1", sub())).toBeNull();
      const offM = hub.subscribeMember(O1, M1, msub())!;
      hub.subscribeMember(O1, M1, msub());
      offM();
      offM();
      expect(hub.subscribeMember(O1, M1, msub())).not.toBeNull();
      expect(hub.subscribeMember(O1, M1, msub())).toBeNull();
    });

    it("closeAll resets per-caller counts", () => {
      const { hub } = setupCaller();
      for (let i = 0; i < 2; i++) {
        hub.subscribe(O1, R1, "u1", sub());
        hub.subscribeMember(O1, M1, msub());
      }
      hub.closeAll();
      for (let i = 0; i < 2; i++) {
        expect(hub.subscribe(O1, R1, "u1", sub())).not.toBeNull();
        expect(hub.subscribeMember(O1, M1, msub())).not.toBeNull();
      }
    });

    it("a refused per-caller subscribe does not consume the process cap", () => {
      const { hub } = setupCaller(1, 2);
      expect(hub.subscribe(O1, R1, "u1", sub())).not.toBeNull();
      expect(hub.subscribe(O1, R1, "u1", sub())).toBeNull();
      expect(hub.subscribe(O1, R1, "u1", sub())).toBeNull();
      expect(hub.size()).toBe(1);
      expect(hub.subscribe(O1, R1, "u2", sub())).not.toBeNull();
    });
  });
});

describe("hub callerStreams (PRE-09 liveness)", () => {
  it("is open while any stream is open; closedAt is set when the last one closes", () => {
    const { hub, tm } = setup();
    expect(hub.callerStreams(O1, R1, "u1")).toEqual({ open: false, closedAt: null });
    const a = hub.subscribe(O1, R1, "u1", sub())!;
    const b = hub.subscribe(O1, R1, "u1", sub())!;
    expect(hub.callerStreams(O1, R1, "u1")).toEqual({ open: true, closedAt: null });
    a();
    expect(hub.callerStreams(O1, R1, "u1")).toEqual({ open: true, closedAt: null });
    tm.advance(5000);
    b();
    expect(hub.callerStreams(O1, R1, "u1")).toEqual({ open: false, closedAt: tm.now() });
    expect(hub.callerStreams(O1, R1, "u2").closedAt).toBeNull();
    expect(hub.callerStreams(O2, R1, "u1").closedAt).toBeNull();
  });

  it("subscribe clears closedAt", () => {
    const { hub } = setup();
    hub.subscribe(O1, R1, "u1", sub())!();
    expect(hub.callerStreams(O1, R1, "u1").closedAt).not.toBeNull();
    hub.subscribe(O1, R1, "u1", sub());
    expect(hub.callerStreams(O1, R1, "u1")).toEqual({ open: true, closedAt: null });
  });

  it("closeAll records closedAt = now for every open caller", () => {
    const { hub, tm } = setup();
    hub.subscribe(O1, R1, "u1", sub());
    hub.subscribe(O1, R1, "u2", sub());
    tm.advance(1234);
    hub.closeAll();
    for (const u of ["u1", "u2"])
      expect(hub.callerStreams(O1, R1, u)).toEqual({ open: false, closedAt: tm.now() });
  });

  it("prunes old closed times once the map is large", () => {
    const tm = fakeTimers();
    const hub = createHub({ ...tm, closedKeepMs: 1000 });
    hub.subscribe(O1, R1, "old", sub())!();
    tm.advance(5000);
    for (let i = 0; i < 300; i++) hub.subscribe(O1, R1, `u${i}`, sub())!();
    // every u<i> is open; close them all to grow the map past 256
    hub.closeAll();
    expect(hub.callerStreams(O1, R1, "old").closedAt).toBeNull();
    expect(hub.callerStreams(O1, R1, "u299").closedAt).toBe(tm.now());
  });
});
