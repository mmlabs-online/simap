import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLAN_IMAGE_LIMITS, PLAN_OPACITY, parsePlanOpacity } from "./plan-image";

describe("plan image limits", () => {
  it("are 2,097,152 bytes and 2,048 px", () => {
    expect(PLAN_IMAGE_LIMITS).toEqual({ maxBytes: 2_097_152, maxPx: 2048 });
    expect(PLAN_OPACITY).toEqual({ min: 0, max: 100, step: 10, default: 40 });
  });

  it("the migration's checks contain the same literals (drift guard)", () => {
    const sql = readFileSync("db/migrations/20261213150000_room_plan_image.sql", "utf8");
    expect(sql).toContain(`width between 1 and ${PLAN_IMAGE_LIMITS.maxPx}`);
    expect(sql).toContain(`height between 1 and ${PLAN_IMAGE_LIMITS.maxPx}`);
    expect(sql).toContain(`size_bytes between 1 and ${PLAN_IMAGE_LIMITS.maxBytes}`);
    expect(sql).toContain(`opacity smallint not null default ${PLAN_OPACITY.default}`);
    expect(sql).toContain(`opacity between ${PLAN_OPACITY.min} and ${PLAN_OPACITY.max}`);
    expect(sql).toContain(`opacity % ${PLAN_OPACITY.step} = 0`);
  });
});

describe("parsePlanOpacity", () => {
  it("accepts 0, 40 and 100", () => {
    for (const n of [0, 10, 40, 100])
      expect(parsePlanOpacity({ opacity: n })).toEqual({ ok: true, opacity: n });
  });

  it("refuses off-step, out-of-range, non-integer, non-number and wrong shapes", () => {
    const bad: unknown[] = [
      { opacity: 45 },
      { opacity: -10 },
      { opacity: 110 },
      { opacity: "40" },
      { opacity: 40.5 },
      { opacity: null },
      { opacity: true },
      {},
      { opacity: 40, x: 1 },
      { x: 40 },
      [40],
      [{ opacity: 40 }],
      null,
      40,
      "40",
    ];
    for (const b of bad) expect(parsePlanOpacity(b)).toEqual({ ok: false });
  });
});
