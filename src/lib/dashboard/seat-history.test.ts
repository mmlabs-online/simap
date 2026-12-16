import { describe, expect, it } from "vitest";
import {
  buildSeatHistory,
  type SeatHistoryEvent,
  type SeatHistoryHints,
  type SeatHistoryScope,
} from "./seat-history";

const NOW = Date.parse("2026-12-16T05:00:00Z"); // 12:00 UTC+7 on 2026-12-16
const ORG: SeatHistoryScope = { kind: "org" };
const roomScope = (roomId: string): SeatHistoryScope => ({
  kind: "room",
  roomId,
  roomCode: "A",
  roomName: "Room A",
});
const NO_HINTS: SeatHistoryHints = { seatRoom: new Map(), rooms: [] };

let seq = 0;
/** `at` is an ISO instant; `plus` adds microseconds. */
function ev(
  action: string,
  entityId: string | null,
  at: string,
  o: Partial<SeatHistoryEvent> = {},
): SeatHistoryEvent {
  return {
    id: `id-${String(++seq).padStart(6, "0")}`,
    action,
    entityId,
    atUs: Date.parse(at) * 1000,
    code: null,
    roomId: null,
    room: null,
    memberId: null,
    from: null,
    to: null,
    released: false,
    ...o,
  };
}

const build = (
  events: SeatHistoryEvent[],
  o: {
    range?: 30 | 90 | 365;
    scope?: SeatHistoryScope;
    hints?: SeatHistoryHints;
    nowMs?: number;
  } = {},
) =>
  buildSeatHistory(events, {
    nowMs: o.nowMs ?? NOW,
    range: o.range ?? 30,
    scope: o.scope ?? ORG,
    firstAuditAtUs: events.length ? Math.min(...events.map((e) => e.atUs)) : null,
    hints: o.hints ?? NO_HINTS,
  });

const pair = (d: { total: number | null; assigned: number | null }) => [d.total, d.assigned];
const at = (dto: ReturnType<typeof build>, day: string) => dto.days.find((d) => d.day === day)!;

describe("buildSeatHistory", () => {
  it("create/assign/replace/unassign/release series", () => {
    const events = [
      ev("room.create", "R1", "2026-12-10T03:00:00Z", { code: "A" }),
      ev("seat.create", "S1", "2026-12-10T03:00:01Z", { room: "A" }),
      ev("seat.create", "S2", "2026-12-10T03:00:02Z", { room: "A" }),
      ev("seat.assign", "S1", "2026-12-12T03:00:00Z", { memberId: "M1" }),
      ev("seat.assign", "S2", "2026-12-12T03:00:00Z", { memberId: "M2" }),
      ev("seat.replace", "S2", "2026-12-13T03:00:00Z", { memberId: "M3" }),
      ev("seat.unassign", "S1", "2026-12-14T03:00:00Z"),
      ev("seat.release", "S2", "2026-12-15T03:00:00Z"),
    ];
    const org = build(events);
    expect(pair(at(org, "2026-12-10"))).toEqual([2, 0]);
    expect(pair(at(org, "2026-12-11"))).toEqual([2, 0]);
    expect(pair(at(org, "2026-12-12"))).toEqual([2, 2]);
    expect(pair(at(org, "2026-12-13"))).toEqual([2, 2]);
    expect(pair(at(org, "2026-12-14"))).toEqual([2, 1]);
    expect(pair(at(org, "2026-12-15"))).toEqual([2, 0]);
    expect(pair(at(org, "2026-12-16"))).toEqual([2, 0]);
    const room = build(events, { scope: roomScope("R1") });
    expect(room.days.map(pair)).toEqual(org.days.map(pair));
  });

  it("deleted seat (deleteSeat row without roomId)", () => {
    const events = [
      ev("room.create", "R1", "2026-12-10T03:00:00Z", { code: "A" }),
      ev("room.create", "R2", "2026-12-10T03:00:00Z", { code: "B" }),
      ev("seat.create", "S1", "2026-12-10T03:00:01Z", { room: "A" }),
      ev("seat.create", "S2", "2026-12-10T03:00:01Z", { room: "B" }),
      ev("seat.delete", "S1", "2026-12-12T03:00:00Z"),
    ];
    expect(pair(at(build(events), "2026-12-12"))).toEqual([1, 0]);
    expect(pair(at(build(events, { scope: roomScope("R1") }), "2026-12-12"))).toEqual([0, 0]);
    expect(pair(at(build(events, { scope: roomScope("R1") }), "2026-12-11"))).toEqual([1, 0]);
  });

  it("forced room delete with and without per-seat rows give identical series", () => {
    const base = [
      ev("room.create", "R1", "2026-12-10T03:00:00Z", { code: "A" }),
      ev("seat.create", "S1", "2026-12-10T03:00:01Z", { room: "A" }),
      ev("seat.create", "S2", "2026-12-10T03:00:01Z", { room: "A" }),
      ev("seat.assign", "S1", "2026-12-11T03:00:00Z", { memberId: "M1" }),
    ];
    const T = "2026-12-13T03:00:00Z";
    const bare = [...base, ev("room.delete", "R1", T, { code: "A" })];
    const full = [
      ...base,
      ev("room.delete", "R1", T, { code: "A" }),
      ev("seat.release", "S1", T),
      ev("seat.delete", "S1", T, { roomId: "R1" }),
      ev("seat.delete", "S2", T, { roomId: "R1" }),
    ];
    const a = build(bare);
    expect(a.days.map(pair)).toEqual(build(full).days.map(pair));
    expect(pair(at(a, "2026-12-12"))).toEqual([2, 1]);
    expect(pair(at(a, "2026-12-13"))).toEqual([0, 0]);
  });

  it("member.deactivate released with and without seat.release rows; released:false empties nothing", () => {
    const base = [
      ev("room.create", "R1", "2026-12-10T03:00:00Z", { code: "A" }),
      ev("seat.create", "S1", "2026-12-10T03:00:01Z", { room: "A" }),
      ev("seat.assign", "S1", "2026-12-11T03:00:00Z", { memberId: "M1" }),
    ];
    const T = "2026-12-13T03:00:00Z";
    const bare = [...base, ev("member.deactivate", "M1", T, { released: true })];
    const full = [...bare, ev("seat.release", "S1", T)];
    expect(build(bare).days.map(pair)).toEqual(build(full).days.map(pair));
    expect(pair(at(build(bare), "2026-12-13"))).toEqual([1, 0]);
    const kept = [...base, ev("member.deactivate", "M1", T, { released: false })];
    expect(pair(at(build(kept), "2026-12-13"))).toEqual([1, 1]);
  });

  it("disable then enable: room scope 0/0 + disabled, org drops; unassign rows share the timestamp", () => {
    const events = [
      ev("room.create", "R1", "2026-12-10T03:00:00Z", { code: "A" }),
      ev("room.create", "R2", "2026-12-10T03:00:00Z", { code: "B" }),
      ev("seat.create", "S1", "2026-12-10T03:00:01Z", { room: "A" }),
      ev("seat.create", "S2", "2026-12-10T03:00:01Z", { room: "B" }),
      ev("seat.assign", "S1", "2026-12-10T03:00:02Z", { memberId: "M1" }),
      ev("seat.assign", "S2", "2026-12-10T03:00:02Z", { memberId: "M2" }),
      ev("seat.unassign", "S1", "2026-12-12T03:00:00Z"),
      ev("room.disable", "R1", "2026-12-12T03:00:00Z"),
      ev("room.enable", "R1", "2026-12-14T03:00:00Z"),
    ];
    const org = build(events);
    expect(pair(at(org, "2026-12-11"))).toEqual([2, 2]);
    expect(pair(at(org, "2026-12-12"))).toEqual([1, 1]);
    expect(pair(at(org, "2026-12-13"))).toEqual([1, 1]);
    expect(pair(at(org, "2026-12-14"))).toEqual([2, 1]);
    const room = build(events, { scope: roomScope("R1") });
    expect(at(room, "2026-12-12")).toEqual({
      day: "2026-12-12",
      total: 0,
      assigned: 0,
      disabled: true,
    });
    expect(at(room, "2026-12-14").disabled).toBeUndefined();
    expect(pair(at(room, "2026-12-14"))).toEqual([1, 0]);
  });

  it("disable and enable on the same day: the day-end state counts", () => {
    const events = [
      ev("room.create", "R1", "2026-12-10T03:00:00Z", { code: "A" }),
      ev("seat.create", "S1", "2026-12-10T03:00:01Z", { room: "A" }),
      ev("room.disable", "R1", "2026-12-12T01:00:00Z"),
      ev("room.enable", "R1", "2026-12-12T02:00:00Z"),
    ];
    expect(pair(at(build(events), "2026-12-12"))).toEqual([1, 0]);
    expect(at(build(events, { scope: roomScope("R1") }), "2026-12-12").disabled).toBeUndefined();
  });

  it("rename then seat.create under the new code; reused code maps new seats to the new room", () => {
    const events = [
      ev("room.create", "R1", "2026-12-10T03:00:00Z", { code: "A" }),
      ev("room.update", "R1", "2026-12-11T03:00:00Z", { from: "A", to: "B" }),
      ev("seat.create", "S1", "2026-12-11T04:00:00Z", { room: "B" }),
      ev("room.delete", "R1", "2026-12-12T03:00:00Z", { code: "B" }),
      ev("room.create", "R2", "2026-12-13T03:00:00Z", { code: "B" }),
      ev("seat.create", "S2", "2026-12-13T04:00:00Z", { room: "B" }),
    ];
    const r1 = build(events, { scope: roomScope("R1") });
    expect(pair(at(r1, "2026-12-11"))).toEqual([1, 0]);
    expect(pair(at(r1, "2026-12-13"))).toEqual([0, 0]);
    const r2 = build(events, { scope: roomScope("R2") });
    expect(pair(at(r2, "2026-12-13"))).toEqual([1, 0]);
    expect(pair(at(r2, "2026-12-12"))).toEqual([null, null]);
  });

  it("seat -> room resolution: meta.roomId, then live seat room, then code, then null", () => {
    const events = [
      ev("room.create", "R1", "2026-12-10T03:00:00Z", { code: "A" }),
      ev("room.create", "R2", "2026-12-10T03:00:00Z", { code: "B" }),
      ev("seat.create", "S1", "2026-12-10T04:00:00Z", { roomId: "R2", room: "A" }),
      ev("seat.create", "S2", "2026-12-10T04:00:00Z", { room: "A" }),
      ev("seat.create", "S3", "2026-12-10T04:00:00Z", { room: "A" }),
      ev("seat.create", "S4", "2026-12-10T04:00:00Z"),
    ];
    const hints: SeatHistoryHints = { seatRoom: new Map([["S2", "R2"]]), rooms: [] };
    const day = "2026-12-10";
    expect(pair(at(build(events, { scope: roomScope("R1"), hints }), day))).toEqual([1, 0]); // S3
    expect(pair(at(build(events, { scope: roomScope("R2"), hints }), day))).toEqual([2, 0]); // S1, S2
    expect(pair(at(build(events, { hints }), day))).toEqual([4, 0]); // S4 counts org-wide only
  });

  it("assign on an unknown seat adds it", () => {
    const events = [
      ev("seat.assign", "S9", "2026-12-12T03:00:00Z", { memberId: "M1", room: null }),
    ];
    expect(pair(at(build(events), "2026-12-12"))).toEqual([1, 1]);
  });

  it("same-timestamp shuffle gives the same series in every id order", () => {
    const T1 = "2026-12-11T03:00:00Z";
    const T2 = "2026-12-13T03:00:00Z";
    const mk = () => [
      ev("room.create", "R1", T1, { code: "A" }),
      ev("seat.create", "S1", T1, { room: "A" }),
      ev("seat.assign", "S1", T1, { memberId: "M1" }),
      ev("seat.release", "S1", T2),
      ev("seat.delete", "S1", T2),
      ev("room.delete", "R1", T2, { code: "A" }),
    ];
    const orders = [
      [0, 1, 2, 3, 4, 5],
      [5, 4, 3, 2, 1, 0],
      [2, 0, 1, 4, 5, 3],
      [1, 2, 0, 5, 3, 4],
    ];
    const want = build(mk()).days.map(pair);
    expect(pair(at(build(mk()), "2026-12-12"))).toEqual([1, 1]);
    expect(pair(at(build(mk()), "2026-12-13"))).toEqual([0, 0]);
    for (const order of orders) {
      // Same rows, ids reassigned so the id order differs.
      const rows = mk();
      const reId = order.map((src, i) => ({
        ...rows[src]!,
        id: `x-${String(i).padStart(3, "0")}`,
      }));
      expect(build(reId).days.map(pair)).toEqual(want);
    }
  });

  it("16:59:59.999Z and 17:00:00Z fall on different UTC+7 days", () => {
    const events = [
      ev("room.create", "R1", "2026-12-09T03:00:00Z", { code: "A" }),
      ev("seat.create", "S1", "2026-12-10T16:59:59.999Z", { room: "A" }),
      ev("seat.create", "S2", "2026-12-10T17:00:00Z", { room: "A" }),
    ];
    const dto = build(events);
    expect(pair(at(dto, "2026-12-10"))).toEqual([1, 0]);
    expect(pair(at(dto, "2026-12-11"))).toEqual([2, 0]);
  });

  it("today is as of now; rows stamped after now are folded into today", () => {
    const events = [
      ev("room.create", "R1", "2026-12-10T03:00:00Z", { code: "A" }),
      ev("seat.create", "S1", "2026-12-16T04:59:00Z", { room: "A" }), // now - 1 min
      ev("seat.create", "S2", "2026-12-16T05:00:01Z", { room: "A" }), // skew
    ];
    const dto = build(events);
    expect(dto.to).toBe("2026-12-16");
    expect(pair(at(dto, "2026-12-15"))).toEqual([0, 0]);
    expect(pair(at(dto, "2026-12-16"))).toEqual([2, 0]);
  });

  it("days before firstDataDay are null; a non-seat first row sets it; no audit rows -> all null", () => {
    const dto = build([
      ev("member.invite", null, "2026-12-12T03:00:00Z"),
      ev("room.create", "R1", "2026-12-13T03:00:00Z", { code: "A" }),
    ]);
    expect(dto.firstDataDay).toBe("2026-12-12");
    expect(pair(at(dto, "2026-12-11"))).toEqual([null, null]);
    expect(pair(at(dto, "2026-12-12"))).toEqual([0, 0]);

    const none = build([]);
    expect(none.firstDataDay).toBeNull();
    expect(none.days.every((d) => d.total === null && d.assigned === null)).toBe(true);
  });

  it("room scope: null before room.create; a live room without room.create counts from firstDataDay", () => {
    const events = [
      ev("room.create", "R0", "2026-12-08T03:00:00Z", { code: "Z" }),
      ev("room.create", "R1", "2026-12-12T03:00:00Z", { code: "A" }),
      ev("seat.create", "S1", "2026-12-12T03:00:01Z", { room: "A" }),
    ];
    const r1 = build(events, { scope: roomScope("R1") });
    expect(pair(at(r1, "2026-12-11"))).toEqual([null, null]);
    expect(pair(at(r1, "2026-12-12"))).toEqual([1, 0]);
    const legacy = build(events, { scope: roomScope("R-old") });
    expect(pair(at(legacy, "2026-12-08"))).toEqual([0, 0]);
    expect(pair(at(legacy, "2026-12-07"))).toEqual([null, null]);
  });

  it("dense arrays of length 30/90/365 with correct from/to across month and year boundaries", () => {
    for (const range of [30, 90, 365] as const) {
      const dto = build([ev("room.create", "R1", "2025-01-01T00:00:00Z")], { range });
      expect(dto.days).toHaveLength(range);
      expect(dto.to).toBe("2026-12-16");
      expect(dto.days[0]!.day).toBe(dto.from);
      expect(dto.days[range - 1]!.day).toBe(dto.to);
    }
    expect(build([], { range: 30 }).from).toBe("2026-11-17");
    expect(build([], { range: 90 }).from).toBe("2026-09-18");
    expect(build([], { range: 365 }).from).toBe("2025-12-17");
    const jan = build([], { nowMs: Date.parse("2027-01-02T05:00:00Z") });
    expect(jan.from).toBe("2026-12-04");
    const days = jan.days.map((d) => d.day);
    expect(days).toContain("2026-12-31");
    expect(new Set(days).size).toBe(30);
  });

  it("events before from build the carried-in state of the first day", () => {
    const events = [
      ev("room.create", "R1", "2026-01-01T03:00:00Z", { code: "A" }),
      ev("seat.create", "S1", "2026-01-01T03:00:01Z", { room: "A" }),
      ev("seat.assign", "S1", "2026-02-01T03:00:00Z", { memberId: "M1" }),
    ];
    const dto = build(events);
    expect(pair(dto.days[0]!)).toEqual([1, 1]);
  });

  it("DTO keys: only the documented keys, no member ids", () => {
    const dto = build([
      ev("room.create", "R1", "2026-12-10T03:00:00Z", { code: "A" }),
      ev("seat.create", "S1", "2026-12-10T03:00:01Z", { room: "A" }),
      ev("seat.assign", "S1", "2026-12-11T03:00:00Z", { memberId: "member-secret" }),
    ]);
    expect(Object.keys(dto).sort()).toEqual(
      ["days", "firstDataDay", "from", "generatedAt", "range", "scope", "to"].sort(),
    );
    expect(Object.keys(dto.days[0]!).sort()).toEqual(["assigned", "day", "total"]);
    expect(JSON.stringify(dto)).not.toContain("member-secret");
    expect(dto.generatedAt).toBe(new Date(NOW).toISOString());
  });
});
