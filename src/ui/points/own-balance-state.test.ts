import { describe, expect, it } from "vitest";
import type { PointsBalanceDto } from "@/lib/points/history";
import { balanceFromResult } from "./own-balance-state";
import type { PointsMemberResult } from "./points-member-api";

const dto = (spend: unknown) =>
  ({
    ok: true,
    status: 200,
    value: { month: "2026-12", spend, earnedThisMonth: 0, earnedAllTime: 0 },
  }) as PointsMemberResult<PointsBalanceDto>;

describe("balanceFromResult", () => {
  it("returns spend, including 0", () => {
    expect(balanceFromResult(dto(120))).toBe(120);
    expect(balanceFromResult(dto(0))).toBe(0);
  });
  it("returns null on failures", () => {
    for (const [code, status] of [
      ["points_off", 409],
      ["internal", 500],
      ["unauthenticated", 401],
    ] as const)
      expect(balanceFromResult({ ok: false, code, status })).toBeNull();
  });
  it("returns null when spend is missing or not a number", () => {
    expect(balanceFromResult(dto(undefined))).toBeNull();
    expect(balanceFromResult(dto("5"))).toBeNull();
    expect(balanceFromResult(dto(NaN))).toBeNull();
  });
});
