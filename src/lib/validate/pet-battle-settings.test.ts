import { describe, expect, it } from "vitest";
import { validatePetBattleSettingsPut as validate } from "./pet-battle-settings";

const BODY = { enabled: true, maxStake: 20, dailyStakeCap: 50 };
const field = (over: Record<string, unknown>) => {
  const r = validate({ ...BODY, ...over });
  return r.ok ? "ok" : r.kind === "field" ? r.field : "body";
};

describe("validatePetBattleSettingsPut", () => {
  it("accepts the three settings", () => {
    expect(validate(BODY)).toEqual({ ok: true, value: BODY });
  });

  it("highest stake: a whole number from 1 to 1000", () => {
    for (const maxStake of [0, 1001, 1.5, "20", null]) {
      expect(field({ maxStake, dailyStakeCap: 10_000 })).toBe("maxStake");
    }
    expect(field({ maxStake: 1 })).toBe("ok");
    expect(field({ maxStake: 1000, dailyStakeCap: 1000 })).toBe("ok");
  });

  it("daily cap: a whole number from 1 to 10000, not below the highest stake", () => {
    for (const dailyStakeCap of [0, 10_001, 30.5, "50", null]) {
      expect(field({ dailyStakeCap })).toBe("dailyStakeCap");
    }
    expect(field({ dailyStakeCap: 10_000 })).toBe("ok");
    expect(field({ maxStake: 1, dailyStakeCap: 1 })).toBe("ok");
    expect(field({ maxStake: 40, dailyStakeCap: 40 })).toBe("ok");
    expect(field({ maxStake: 40, dailyStakeCap: 39 })).toBe("dailyStakeCap");
  });

  it("a wrong type in enabled names it; with both numbers bad the highest stake is named", () => {
    expect(field({ enabled: "yes" })).toBe("enabled");
    expect(field({ maxStake: 0, dailyStakeCap: 0 })).toBe("maxStake");
  });

  it("a missing or extra key, an array and null are body errors", () => {
    const { enabled: _enabled, ...missing } = BODY;
    for (const input of [missing, { ...BODY, extra: 1 }, [BODY], null, "x", 1]) {
      expect(validate(input)).toEqual({ ok: false, kind: "body" });
    }
  });
});
