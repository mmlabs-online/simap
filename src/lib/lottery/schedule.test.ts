import { describe, expect, it } from "vitest";
import {
  anchorOnSave,
  ceilToMinute,
  effectiveAnchor,
  nextDrawAt,
  salesCloseAt,
  salesCloseMs,
} from "./schedule";
import { LOTTERY_MAX_TICKETS_PER_MEMBER, LOTTERY_SALES_CLOSE_MS } from "./types";

const d = (s: string) => new Date(s);
const iso = (t: Date) => t.toISOString();
const MIN = 60_000;

describe("ceilToMinute", () => {
  it("rounds up, an exact minute stays", () => {
    expect(iso(ceilToMinute(d("2026-12-20T02:17:40Z")))).toBe("2026-12-20T02:18:00.000Z");
    expect(iso(ceilToMinute(d("2026-12-20T02:18:00.000Z")))).toBe("2026-12-20T02:18:00.000Z");
    expect(iso(ceilToMinute(d("2026-12-20T02:18:00.001Z")))).toBe("2026-12-20T02:19:00.000Z");
  });
});

describe("nextDrawAt", () => {
  // Enabled at 09:17:40 (UTC+7) -> anchor 09:18 = 02:18Z.
  const anchor = d("2026-12-20T02:18:00Z");
  it("spec example 90 min: 10:48, 12:18, 13:48", () => {
    const now = d("2026-12-20T02:17:40Z");
    const a = nextDrawAt({ now, anchor, intervalMinutes: 90 });
    expect(iso(a)).toBe("2026-12-20T03:48:00.000Z");
    const b = nextDrawAt({ now: a, anchor, intervalMinutes: 90, after: a });
    expect(iso(b)).toBe("2026-12-20T05:18:00.000Z");
    const c = nextDrawAt({ now: b, anchor, intervalMinutes: 90, after: b });
    expect(iso(c)).toBe("2026-12-20T06:48:00.000Z");
  });
  it("spec example 1 min: 09:19, 09:20", () => {
    const now = d("2026-12-20T02:17:40Z");
    const a = nextDrawAt({ now, anchor, intervalMinutes: 1 });
    expect(iso(a)).toBe("2026-12-20T02:19:00.000Z");
    expect(iso(nextDrawAt({ now: a, anchor, intervalMinutes: 1, after: a }))).toBe(
      "2026-12-20T02:20:00.000Z",
    );
  });
  it("first slot is anchor + I (k >= 1) for 9 min, 10 min and 24 h, even when now < anchor", () => {
    const now = d("2026-12-20T02:10:00Z");
    for (const m of [9, 10, 1440])
      expect(nextDrawAt({ now, anchor, intervalMinutes: m }).getTime()).toBe(
        anchor.getTime() + m * MIN,
      );
  });
  it("window edge: a slot exactly the window away is skipped", () => {
    // 9 min: window 10 s.
    expect(iso(nextDrawAt({ now: d("2026-12-20T02:26:50Z"), anchor, intervalMinutes: 9 }))).toBe(
      "2026-12-20T02:36:00.000Z",
    );
    expect(
      iso(nextDrawAt({ now: d("2026-12-20T02:26:49.999Z"), anchor, intervalMinutes: 9 })),
    ).toBe("2026-12-20T02:27:00.000Z");
    // 10 min: window 1 min.
    expect(iso(nextDrawAt({ now: d("2026-12-20T02:27:00Z"), anchor, intervalMinutes: 10 }))).toBe(
      "2026-12-20T02:38:00.000Z",
    );
    expect(
      iso(nextDrawAt({ now: d("2026-12-20T02:26:59.999Z"), anchor, intervalMinutes: 10 })),
    ).toBe("2026-12-20T02:28:00.000Z");
  });
  it("idle gap of 3 days at 1 min lands on a slot more than 10 s away", () => {
    const now = d("2026-12-23T02:20:25Z");
    const t = nextDrawAt({ now, anchor, intervalMinutes: 1, after: d("2026-12-20T02:19:00Z") });
    expect(iso(t)).toBe("2026-12-23T02:21:00.000Z");
    expect((t.getTime() - anchor.getTime()) % MIN).toBe(0);
    expect(t.getTime()).toBeGreaterThan(now.getTime() + 10_000);
  });
  it("interval change 240 -> 1 keeps the open draw: next = its time + 1 min", () => {
    const open = d("2026-12-20T09:18:00Z");
    expect(
      iso(
        nextDrawAt({
          now: new Date(open.getTime() - MIN),
          anchor: open,
          intervalMinutes: 1,
          after: open,
        }),
      ),
    ).toBe("2026-12-20T09:19:00.000Z");
  });
  it("no realignment across UTC+7 midnight: anchor 23:59 UTC+7, 90 min -> 01:29", () => {
    const a = d("2026-12-20T16:59:00Z");
    expect(iso(nextDrawAt({ now: a, anchor: a, intervalMinutes: 90 }))).toBe(
      "2026-12-20T18:29:00.000Z",
    );
  });
  it("after guard: a slot at or before `after` is never returned", () => {
    const after = d("2026-12-20T05:00:00Z");
    const t = nextDrawAt({ now: anchor, anchor, intervalMinutes: 60, after });
    expect(t.getTime()).toBeGreaterThan(after.getTime());
    expect(iso(t)).toBe("2026-12-20T05:18:00.000Z");
  });
});

describe("salesCloseMs / salesCloseAt", () => {
  it("boundary: under 10 min = 10 s, 10 min or more = 1 min", () => {
    for (const m of [1, 9]) expect(salesCloseMs(m)).toBe(10_000);
    for (const m of [10, 90, 1440]) expect(salesCloseMs(m)).toBe(60_000);
  });
  it("salesCloseAt = drawAt minus the window", () => {
    expect(iso(salesCloseAt(d("2026-12-20T21:00:00Z"), 1))).toBe("2026-12-20T20:59:50.000Z");
    expect(iso(salesCloseAt(d("2026-12-20T21:00:00Z"), 240))).toBe("2026-12-20T20:59:00.000Z");
  });
  it("constants", () => {
    expect(LOTTERY_SALES_CLOSE_MS).toBe(60_000);
    expect(LOTTERY_MAX_TICKETS_PER_MEMBER).toBe(500);
  });
});

describe("effectiveAnchor", () => {
  const now = d("2026-12-20T02:17:40Z");
  it("the anchor wins, else `after`, else now rounded up", () => {
    const a = d("2026-12-19T00:00:00Z");
    const after = d("2026-12-20T05:00:00Z");
    expect(effectiveAnchor(a, after, now)).toBe(a);
    expect(effectiveAnchor(null, after, now)).toBe(after);
    expect(iso(effectiveAnchor(null, null, now))).toBe("2026-12-20T02:18:00.000Z");
  });
});

describe("anchorOnSave", () => {
  const now = d("2026-12-20T02:17:40Z");
  const selling = d("2026-12-20T03:00:00Z");
  const base = { enabling: false, intervalChanged: false, enabledAfter: true, now };
  it("enabling: the selling draw's time, else the save moment rounded up", () => {
    expect(anchorOnSave({ ...base, enabling: true, sellingDrawAt: selling })).toBe(selling);
    expect(iso(anchorOnSave({ ...base, enabling: true, sellingDrawAt: null })!)).toBe(
      "2026-12-20T02:18:00.000Z",
    );
  });
  it("an interval change while enabled behaves the same", () => {
    expect(anchorOnSave({ ...base, intervalChanged: true, sellingDrawAt: selling })).toBe(selling);
    expect(iso(anchorOnSave({ ...base, intervalChanged: true, sellingDrawAt: null })!)).toBe(
      "2026-12-20T02:18:00.000Z",
    );
  });
  it("disabled interval change and no change leave the anchor", () => {
    expect(
      anchorOnSave({ ...base, enabledAfter: false, intervalChanged: true, sellingDrawAt: selling }),
    ).toBeNull();
    expect(anchorOnSave({ ...base, sellingDrawAt: selling })).toBeNull();
  });
});
