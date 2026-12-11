import { describe, expect, it } from "vitest";
import {
  dropRefund,
  exitRefunds,
  planAdd,
  queueLimit,
  refundAmount,
  refundsOf,
  removeItem,
  settle,
  settleSplit,
  trim,
  type LoungeItem,
  type LoungeState,
} from "./lounge";

// 2026-12-08 10:00 in UTC+7.
const T0 = Date.UTC(2026, 11, 8, 3, 0, 0);
const WD = "2026-12-08";
const item = (n: number, memberId = "m1", durationMs = 1000): LoungeItem => ({
  id: `i${n}`,
  trackId: `t${n}`,
  memberId,
  durationMs,
  paid: 0,
});
const state = (items: LoungeItem[], start = T0): LoungeState => ({
  workDate: WD,
  headStartedAtMs: start,
  items,
});

describe("settle", () => {
  it("before the head ends returns the same state", () => {
    const s = state([item(1), item(2)]);
    expect(settle(s, T0 + 999)).toBe(s);
  });

  it("chains several ended items exactly, with no drift", () => {
    const s = state([item(1, "m1", 1000), item(2, "m1", 2500), item(3, "m1", 4000)]);
    const r = settle(s, T0 + 3600)!;
    expect(r.items.map((x) => x.id)).toEqual(["i3"]);
    expect(r.headStartedAtMs).toBe(T0 + 3500);
    expect(settle(s, T0 + 1000)!.headStartedAtMs).toBe(T0 + 1000);
  });

  it("all ended is undefined (silent); undefined stays undefined", () => {
    expect(settle(state([item(1), item(2)]), T0 + 2000)).toBeUndefined();
    expect(settle(undefined, T0)).toBeUndefined();
  });

  it("a state of an earlier work date is empty", () => {
    const s = { ...state([item(1)]), workDate: "2026-12-07" };
    expect(settle(s, T0)).toBeUndefined();
  });

  it("a head still playing at the UTC+7 midnight is cut", () => {
    const midnight = Date.UTC(2026, 11, 8, 17, 0, 0);
    const s = state([item(1, "m1", 600_000)], midnight - 1000);
    expect(settle(s, midnight - 1)).toBe(s);
    expect(settle(s, midnight + 1000)).toBeUndefined();
  });
});

describe("planAdd", () => {
  it("an empty queue starts the head at now on the UTC+7 work date", () => {
    const r = planAdd(undefined, item(1), T0 + 5);
    expect(r).toEqual({ ok: true, next: state([item(1)], T0 + 5) });
    const late = Date.UTC(2026, 11, 8, 17, 30, 0);
    expect(planAdd(undefined, item(1), late)).toMatchObject({
      ok: true,
      next: { workDate: "2026-12-09" },
    });
  });

  it("a non-empty queue appends and keeps the head start", () => {
    const r = planAdd(state([item(1)]), item(2), T0 + 5);
    expect(r).toMatchObject({ ok: true, next: { headStartedAtMs: T0 } });
    expect(r.ok && r.next.items.map((x) => x.id)).toEqual(["i1", "i2"]);
  });

  it("already_queued for the head or a pending track, before limit and full", () => {
    const full = state(Array.from({ length: 10 }, (_, k) => item(k + 1)));
    expect(planAdd(full, { ...item(1), id: "x" }, T0)).toEqual({
      ok: false,
      code: "already_queued",
    });
    expect(planAdd(state([item(1), item(2)]), { ...item(2), id: "x" }, T0)).toEqual({
      ok: false,
      code: "already_queued",
    });
  });

  it("the 11th item of one member is queue_limit; another member still adds", () => {
    const s = state(Array.from({ length: 10 }, (_, k) => item(k + 1, "m1")));
    expect(planAdd(s, item(11, "m1"), T0)).toEqual({ ok: false, code: "queue_limit" });
    expect(planAdd(s, item(11, "m2"), T0).ok).toBe(true);
  });

  it("the 51st item is queue_full; a member at 10 in a full queue gets queue_limit", () => {
    const items = Array.from({ length: 50 }, (_, k) => item(k + 1, `m${Math.floor(k / 10)}`));
    const s = state(items);
    expect(planAdd(s, item(51, "m9"), T0)).toEqual({ ok: false, code: "queue_full" });
    expect(planAdd(s, item(51, "m0"), T0)).toEqual({ ok: false, code: "queue_limit" });
  });
});

describe("paid", () => {
  it("planAdd keeps paid and id on the appended item; trim and removeItem keep paid", () => {
    const paid = { ...item(2, "m2"), paid: 3 };
    const r = planAdd(state([item(1)]), paid, T0 + 5);
    expect(r.ok && r.next.items[1]).toEqual(paid);
    const s = state([item(1), paid]);
    expect(trim(s, (x) => x.id === "i1", T0 + 5).next?.items).toEqual([paid]);
    expect(removeItem(s, "i1", T0 + 5).next?.items).toEqual([paid]);
  });
});

describe("removeItem and trim", () => {
  it("removing the head starts the next at now", () => {
    const r = removeItem(state([item(1), item(2)]), "i1", T0 + 400);
    expect(r.changed).toBe(true);
    expect(r.next).toEqual(state([item(2)], T0 + 400));
  });

  it("removing a middle item keeps the head start", () => {
    const r = removeItem(state([item(1), item(2), item(3)]), "i2", T0 + 400);
    expect(r.next).toEqual(state([item(1), item(3)]));
  });

  it("removing the last item gives undefined; an unknown id changes nothing", () => {
    expect(removeItem(state([item(1)]), "i1", T0)).toEqual({ next: undefined, changed: true });
    const s = state([item(1)]);
    expect(removeItem(s, "nope", T0)).toEqual({ next: s, changed: false });
    expect(removeItem(undefined, "i1", T0)).toEqual({ next: undefined, changed: false });
  });

  it("trim by predicate; a trimmed head starts the next at now; nothing removed is unchanged", () => {
    const s = state([item(1, "m1"), item(2, "m2"), item(3, "m1")]);
    const byMember = trim(s, (x) => x.memberId === "m1", T0 + 300);
    expect(byMember).toEqual({ next: state([item(2, "m2")], T0 + 300), changed: true });
    const byTrack = trim(s, (x) => x.trackId === "t2", T0 + 300);
    expect(byTrack.next?.headStartedAtMs).toBe(T0);
    expect(trim(s, () => false, T0)).toEqual({ next: s, changed: false });
  });
});

describe("queueLimit and reservations", () => {
  const many = (n: number, member: (i: number) => string) =>
    Array.from({ length: n }, (_, i) => item(i + 1, member(i)));
  it("9 pending + 1 reserved for m1 is queue_limit; 49 + 1 reserved is queue_full; none is null", () => {
    expect(queueLimit(state(many(9, () => "m1")), "m1", ["m1"])).toBe("queue_limit");
    expect(queueLimit(state(many(9, () => "m1")), "m1", [])).toBeNull();
    expect(queueLimit(state(many(49, (i) => `x${i}`)), "m1", ["m2"])).toBe("queue_full");
    expect(queueLimit(state(many(49, (i) => `x${i}`)), "m1", [])).toBeNull();
    expect(queueLimit(undefined, "m1", [])).toBeNull();
  });
  it("planAdd on an empty state with 50 reservations is queue_full; the order is kept", () => {
    const res = Array.from({ length: 50 }, (_, i) => `r${i}`);
    expect(planAdd(undefined, item(1, "m1"), T0, res)).toEqual({ ok: false, code: "queue_full" });
    const s = state(many(10, () => "m1"));
    expect(planAdd(s, { ...item(1), id: "x" }, T0, res)).toEqual({
      ok: false,
      code: "already_queued",
    });
    expect(planAdd(s, item(99, "m1"), T0, res)).toEqual({ ok: false, code: "queue_limit" });
  });
});

describe("dropRefund", () => {
  const item = (id: string, paid: number): LoungeItem => ({
    id,
    trackId: `t${id}`,
    memberId: "m",
    durationMs: 1000,
    paid,
  });
  const st: LoungeState = {
    workDate: "2026-12-08",
    headStartedAtMs: 1000,
    items: [item("a", 3), item("b", 3), item("c", 0)],
  };

  it("pending item -> paid; head with now > start -> ceil(paid/2); head with now == start -> paid; unknown id or paid 0 -> null", () => {
    expect(dropRefund(st, "b", 1500)?.amount).toBe(3);
    expect(dropRefund(st, "a", 1500)?.amount).toBe(2);
    expect(dropRefund(st, "a", 1000)?.amount).toBe(3);
    expect(dropRefund(st, "zz", 1500)).toBeNull();
    expect(dropRefund(st, "c", 1500)).toBeNull();
    expect(dropRefund(undefined, "a", 1500)).toBeNull();
  });
});

describe("settleSplit and refunds", () => {
  const END = Date.UTC(2026, 11, 8, 17, 0, 0); // end of work date 2026-12-08
  const paid = (n: number, p: number, durationMs = 1000): LoungeItem => ({
    ...item(n, "m1", durationMs),
    paid: p,
  });

  it("settleSplit same date: identical to settle (same object when nothing ended), cut null, dropped []", () => {
    const s = state([item(1), item(2)]);
    const a = settleSplit(s, T0 + 500);
    expect(a.next).toBe(s);
    expect(a.cut).toBeNull();
    expect(a.dropped).toEqual([]);
    expect(a.played).toEqual([]);
    const b = settleSplit(s, T0 + 1000);
    expect(b.next).toEqual(settle(s, T0 + 1000));
    expect(b.played.map((x) => x.id)).toEqual(["i1"]);
    expect(settleSplit(s, T0 + 5000).next).toBeUndefined();
    expect(settleSplit(undefined, T0)).toEqual({
      next: undefined,
      played: [],
      cut: null,
      dropped: [],
    });
  });

  it("settleSplit stale: item ending exactly at the cutoff is played; item starting exactly at the cutoff is dropped; item spanning it is cut", () => {
    const now = END + 60_000;
    const exact = settleSplit(state([item(1), item(2)], END - 1000), now);
    expect(exact.played.map((x) => x.id)).toEqual(["i1"]);
    expect(exact.cut).toBeNull();
    expect(exact.dropped.map((x) => x.id)).toEqual(["i2"]);
    expect(exact.next).toBeUndefined();
    const span = settleSplit(state([item(1), item(2), item(3)], END - 999), now);
    expect(span.played).toEqual([]);
    expect(span.cut?.id).toBe("i1");
    expect(span.dropped.map((x) => x.id)).toEqual(["i2", "i3"]);
    const second = settleSplit(state([item(1), item(2), item(3)], END - 1001), now);
    expect(second.played.map((x) => x.id)).toEqual(["i1"]);
    expect(second.cut?.id).toBe("i2");
  });

  it("settleSplit stale several days old: cutoff is the end of s.workDate, not now", () => {
    const r = settleSplit(state([item(1), item(2)], END - 500), END + 5 * 86_400_000);
    expect(r.cut?.id).toBe("i1");
    expect(r.dropped.map((x) => x.id)).toEqual(["i2"]);
  });

  it("settleSplit backwards clock (s.workDate after today): cutoff = now, nothing counted played that had not ended", () => {
    const s = { workDate: "2026-12-09", headStartedAtMs: T0, items: [item(1), item(2)] };
    const r = settleSplit(s, T0 + 500);
    expect(r.played).toEqual([]);
    expect(r.cut?.id).toBe("i1");
    expect(r.dropped.map((x) => x.id)).toEqual(["i2"]);
  });

  it("settleSplit stale with head started at or after the cutoff: head dropped (full), cut null", () => {
    const r = settleSplit(state([item(1), item(2)], END), END + 1000);
    expect(r.cut).toBeNull();
    expect(r.dropped.map((x) => x.id)).toEqual(["i1", "i2"]);
    const later = settleSplit(state([item(1)], END + 10), END + 1000);
    expect(later.dropped.map((x) => x.id)).toEqual(["i1"]);
  });

  it("refundsOf: cut ceil(paid/2), dropped paid, paid 0 left out; paid 1 cut → 1; paid 3 cut → 2", () => {
    expect(
      refundsOf(paid(1, 4), [paid(2, 3), paid(3, 0)]).map((r) => [r.item.id, r.amount]),
    ).toEqual([
      ["i1", 2],
      ["i2", 3],
    ]);
    expect(refundsOf(paid(1, 1), [])[0]?.amount).toBe(1);
    expect(refundsOf(paid(1, 3), [])[0]?.amount).toBe(2);
    expect(refundsOf(null, [])).toEqual([]);
  });

  it("exitRefunds: playing head (now > start) half, head with now == start full, others full, unselected none, undefined state []", () => {
    const s = state([paid(1, 3), paid(2, 3), paid(3, 3)]);
    const all = () => true;
    expect(exitRefunds(s, all, T0 + 1).map((r) => r.amount)).toEqual([2, 3, 3]);
    expect(exitRefunds(s, all, T0).map((r) => r.amount)).toEqual([3, 3, 3]);
    expect(exitRefunds(s, (i) => i.id === "i2", T0 + 1).map((r) => r.item.id)).toEqual(["i2"]);
    expect(exitRefunds(undefined, all, T0)).toEqual([]);
  });

  it("dropRefund, exitRefunds and refundsOf agree for the same head and pending item", () => {
    const s = state([paid(1, 5), paid(2, 5)]);
    const now = T0 + 10;
    const viaExit = exitRefunds(s, () => true, now).map((r) => r.amount);
    const viaDrop = ["i1", "i2"].map((id) => dropRefund(s, id, now)?.amount);
    const viaOf = refundsOf(s.items[0]!, [s.items[1]!]).map((r) => r.amount);
    expect(viaExit).toEqual(viaDrop);
    expect(viaExit).toEqual(viaOf);
    expect(refundAmount(s.items[0]!, true)).toBe(3);
  });
});
