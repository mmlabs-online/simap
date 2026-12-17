import { describe, expect, it } from "vitest";
import { validateLotterySettingsPut } from "./lottery-settings";

const ok = {
  enabled: true,
  intervalMinutes: 240,
  ticketPrice: 10,
  startingJackpot: 1000,
  showWinnerNames: true,
  twoDigitPrize: 100,
};

describe("validateLotterySettingsPut", () => {
  it("accepts the defaults and every boundary: price 1/1000, starting jackpot 0/100000, interval 1/90/1440", () => {
    expect(validateLotterySettingsPut(ok)).toEqual({ ok: true, value: ok });
    for (const ticketPrice of [1, 1000]) {
      expect(validateLotterySettingsPut({ ...ok, ticketPrice }).ok).toBe(true);
    }
    for (const startingJackpot of [0, 100000]) {
      expect(validateLotterySettingsPut({ ...ok, startingJackpot }).ok).toBe(true);
    }
    for (const twoDigitPrize of [0, 100, 10000]) {
      expect(validateLotterySettingsPut({ ...ok, twoDigitPrize }).ok).toBe(true);
    }
    for (const intervalMinutes of [1, 90, 1440]) {
      expect(validateLotterySettingsPut({ ...ok, intervalMinutes }).ok).toBe(true);
    }
  });

  it("422 field: drawInterval 0,1441,1.5,-1; ticketPrice 0,1001,1.5; startingJackpot -1,100001,0.5", () => {
    const cases: [string, unknown[]][] = [
      ["drawInterval", [0, 1441, 1.5, -1]],
      ["ticketPrice", [0, 1001, 1.5]],
      ["startingJackpot", [-1, 100001, 0.5]],
      ["twoDigitPrize", [10001, -1, 1.5, Number.NaN]],
    ];
    for (const [field, values] of cases) {
      for (const v of values) {
        const key = field === "drawInterval" ? "intervalMinutes" : field;
        expect(validateLotterySettingsPut({ ...ok, [key]: v })).toEqual({
          ok: false,
          kind: "field",
          field,
        });
      }
    }
  });

  it("first failing field wins (interval before price)", () => {
    expect(validateLotterySettingsPut({ ...ok, intervalMinutes: 0, ticketPrice: 0 })).toEqual({
      ok: false,
      kind: "field",
      field: "drawInterval",
    });
  });

  it("400 body: null, array, string, missing key, extra keys, wrong types", () => {
    const { showWinnerNames: _drop, ...missing } = ok;
    const { intervalMinutes: _m, ...oldShape } = ok;
    const bad: unknown[] = [
      { ...oldShape, intervalHours: 4 },
      null,
      [],
      "x",
      missing,
      { ...ok, carriedJackpot: 5 },
      { ...ok, ticketCap: 10 },
      { ...ok, enabled: "true" },
      { ...ok, twoDigitPrize: "5" },
      { ...ok, ticketPrice: "10" },
      { ...ok, intervalMinutes: "90" },
      { ...ok, showWinnerNames: 1 },
    ];
    for (const b of bad) expect(validateLotterySettingsPut(b)).toEqual({ ok: false, kind: "body" });
  });

  it("the value has exactly the six keys", () => {
    const r = validateLotterySettingsPut(ok);
    expect(r.ok && Object.keys(r.value).sort()).toEqual(
      [
        "enabled",
        "intervalMinutes",
        "showWinnerNames",
        "startingJackpot",
        "ticketPrice",
        "twoDigitPrize",
      ].sort(),
    );
  });
});
