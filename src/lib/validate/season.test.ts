import { describe, expect, it } from "vitest";
import { validateSeasonPut } from "./season";

describe("validateSeasonPut", () => {
  it("accepts {season} and {season, effects}", () => {
    const noEffects = validateSeasonPut({ season: "christmas" });
    expect(noEffects).toEqual({ ok: true, value: { season: "christmas" } });
    expect(noEffects.ok && "effects" in noEffects.value).toBe(false);
    expect(validateSeasonPut({ season: null })).toEqual({ ok: true, value: { season: null } });
    expect(validateSeasonPut({ season: "christmas", effects: ["snowfall"] })).toEqual({
      ok: true,
      value: { season: "christmas", effects: ["snowfall"] },
    });
    expect(validateSeasonPut({ season: null, effects: [] })).toEqual({
      ok: true,
      value: { season: null, effects: [] },
    });
    expect(validateSeasonPut({ season: "christmas", effects: ["snowfall", "snowfall"] })).toEqual({
      ok: true,
      value: { season: "christmas", effects: ["snowfall"] },
    });
    expect(
      validateSeasonPut({ season: "christmas", effects: ["season-cursor", "snowfall"] }),
    ).toEqual({ ok: true, value: { season: "christmas", effects: ["snowfall", "season-cursor"] } });
  });

  it("malformed bodies -> field body", () => {
    for (const b of [
      "x",
      5,
      [],
      null,
      undefined,
      {},
      { season: 1 },
      { season: true },
      { season: "christmas", org: "x" },
      { effects: [] },
      { season: "christmas", effects: null },
      { season: "christmas", effects: "snowfall" },
      { season: "christmas", effects: [1] },
      { season: "christmas", effects: [null] },
      { season: "christmas", effects: Array(9).fill("snowfall") },
      { season: "christmas", effects: [], x: 1 },
    ]) {
      expect(validateSeasonPut(b)).toEqual({ ok: false, field: "body" });
    }
  });

  it("unlisted strings -> field season", () => {
    for (const s of ["easter", "Christmas", ""]) {
      expect(validateSeasonPut({ season: s })).toEqual({ ok: false, field: "season" });
    }
  });

  it("unlisted season -> field season, checked before effects", () => {
    expect(validateSeasonPut({ season: "easter", effects: ["x"] })).toEqual({
      ok: false,
      field: "season",
    });
  });

  it("effects not offered -> field effects", () => {
    for (const e of [["glitter"], ["Snowfall"], [""]]) {
      expect(validateSeasonPut({ season: "christmas", effects: e })).toEqual({
        ok: false,
        field: "effects",
      });
    }
    expect(validateSeasonPut({ season: null, effects: ["snowfall"] })).toEqual({
      ok: false,
      field: "effects",
    });
  });
  it("tet with both effects is accepted", () => {
    expect(validateSeasonPut({ season: "tet", effects: ["snowfall", "season-cursor"] })).toEqual({
      ok: true,
      value: { season: "tet", effects: ["snowfall", "season-cursor"] },
    });
  });
});
