import { describe, expect, it } from "vitest";
import { validateXidachSettingsPut } from "./xidach-settings";

describe("validateXidachSettingsPut", () => {
  it("accepts true and false", () => {
    for (const enabled of [true, false]) {
      expect(validateXidachSettingsPut({ enabled })).toEqual({ ok: true, enabled });
    }
  });

  it("refuses everything else", () => {
    for (const bad of [
      { enabled: "yes" },
      { enabled: 1 },
      { enabled: null },
      {},
      { on: true },
      { enabled: true, extra: 1 },
      [true],
      null,
    ]) {
      expect(validateXidachSettingsPut(bad)).toEqual({ ok: false });
    }
  });
});
