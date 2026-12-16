import { describe, expect, it } from "vitest";
import { isAlignedSlot, nextDrawAt, salesCloseAt } from "./schedule";
import { LOTTERY_MAX_TICKETS_PER_MEMBER, LOTTERY_SALES_CLOSE_MS } from "./types";

const d = (s: string) => new Date(s);

describe("nextDrawAt", () => {
  it("every allowed interval gives slots aligned to 00:00 UTC+7 (17:00 UTC)", () => {
    const now = d("2026-12-20T17:00:30Z");
    for (const h of [1, 2, 3, 4, 6, 8, 12, 24]) {
      const t = nextDrawAt(now, h);
      expect(isAlignedSlot(t, h)).toBe(true);
      expect(t.getTime()).toBeGreaterThan(now.getTime() + LOTTERY_SALES_CLOSE_MS);
      expect(t.getTime() - now.getTime()).toBeLessThanOrEqual(
        h * 3_600_000 + LOTTERY_SALES_CLOSE_MS,
      );
    }
    const hours: string[] = [];
    let t = d("2026-12-20T16:00:00Z");
    for (let i = 0; i < 6; i++) {
      t = nextDrawAt(t, 4);
      hours.push(t.toISOString().slice(11, 13));
    }
    expect(hours).toEqual(["17", "21", "01", "05", "09", "13"]);
  });

  it("across UTC+7 midnight, sales-close boundary: exactly 1 minute away is skipped", () => {
    expect(nextDrawAt(d("2026-12-20T16:58:59.999Z"), 24).toISOString()).toBe(
      "2026-12-20T17:00:00.000Z",
    );
    expect(nextDrawAt(d("2026-12-20T16:59:00.000Z"), 24).toISOString()).toBe(
      "2026-12-21T17:00:00.000Z",
    );
  });

  it("the slot is strictly after `after`: a 4 h -> 1 h change keeps the open draw and gives the first 1 h slot after it", () => {
    const open = d("2026-12-20T21:00:00Z");
    expect(nextDrawAt(d("2026-12-20T18:00:00Z"), 1, open).toISOString()).toBe(
      "2026-12-20T22:00:00.000Z",
    );
  });

  it("skips missed slots: 3 days after the last draw gives the first slot more than 1 minute from now", () => {
    const now = d("2026-12-23T10:20:00Z");
    expect(nextDrawAt(now, 4, d("2026-12-20T21:00:00Z")).toISOString()).toBe(
      "2026-12-23T13:00:00.000Z",
    );
  });
});

describe("salesCloseAt and constants", () => {
  it("salesCloseAt = drawAt - 1 min; isAlignedSlot true/false", () => {
    expect(salesCloseAt(d("2026-12-20T21:00:00Z")).toISOString()).toBe("2026-12-20T20:59:00.000Z");
    expect(isAlignedSlot(d("2026-12-20T21:00:00Z"), 4)).toBe(true);
    expect(isAlignedSlot(d("2026-12-20T22:00:00Z"), 4)).toBe(false);
  });
  it("constants", () => {
    expect(LOTTERY_SALES_CLOSE_MS).toBe(60_000);
    expect(LOTTERY_MAX_TICKETS_PER_MEMBER).toBe(500);
  });
});
