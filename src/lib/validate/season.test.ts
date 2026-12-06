import { describe, expect, it } from "vitest";
import { validateSeasonPut } from "./season";

describe("validateSeasonPut", () => {
  it("accepts a listed key and null", () => {
    expect(validateSeasonPut({ season: "christmas" })).toEqual({
      ok: true,
      value: { season: "christmas" },
    });
    expect(validateSeasonPut({ season: null })).toEqual({ ok: true, value: { season: null } });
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
    ]) {
      expect(validateSeasonPut(b)).toEqual({ ok: false, field: "body" });
    }
  });

  it("unlisted strings -> field season", () => {
    for (const s of ["easter", "Christmas", ""]) {
      expect(validateSeasonPut({ season: s })).toEqual({ ok: false, field: "season" });
    }
  });
});
