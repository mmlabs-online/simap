import { describe, expect, it } from "vitest";
import { validateMaintenancePut } from "./maintenance";

describe("validateMaintenancePut", () => {
  it("true and false pass", () => {
    for (const enabled of [true, false]) {
      expect(validateMaintenancePut({ enabled })).toEqual({ ok: true, value: { enabled } });
    }
  });

  it("string, null, array, missing and extra keys fail", () => {
    for (const body of [
      "true",
      null,
      [],
      [true],
      {},
      { enabled: "true" },
      { enabled: 1 },
      { enabled: null },
      { on: true },
      { enabled: true, org: "x" },
    ]) {
      expect(validateMaintenancePut(body), JSON.stringify(body)).toEqual({
        ok: false,
        field: "body",
      });
    }
  });
});
