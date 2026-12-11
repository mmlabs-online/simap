import { describe, expect, it } from "vitest";
import { validateAiSettingPut } from "./ai-settings";

const KEY = "k".repeat(24);
const ok = { provider: "anthropic", model: "claude-sonnet-4-5", api_key: KEY };

describe("validateAiSettingPut", () => {
  it("accepts a good body", () => {
    expect(validateAiSettingPut(ok)).toEqual({
      ok: true,
      value: { provider: "anthropic", model: "claude-sonnet-4-5", apiKey: KEY },
    });
  });

  it("non-object, array or extra / missing key -> body", () => {
    for (const b of [null, "x", [], { ...ok, extra: 1 }, { provider: "gemini", model: "m" }]) {
      expect(validateAiSettingPut(b)).toEqual({ ok: false, field: "body" });
    }
  });

  it("bad provider -> provider", () => {
    for (const provider of ["openai", "", 3, null]) {
      expect(validateAiSettingPut({ ...ok, provider })).toEqual({ ok: false, field: "provider" });
    }
  });

  it("bad model -> model", () => {
    for (const model of ["", " m", "m ", "a".repeat(101), "a b", "mô-hình", 5]) {
      expect(validateAiSettingPut({ ...ok, model })).toEqual({ ok: false, field: "model" });
    }
    expect(validateAiSettingPut({ ...ok, model: "a".repeat(100) }).ok).toBe(true);
  });

  it("bad api_key -> api_key, and the result never echoes it", () => {
    for (const api_key of [
      "k".repeat(19),
      "k".repeat(513),
      `${"k".repeat(12)} ${"k".repeat(12)}`,
      `${KEY}\n`,
      `${KEY}é`,
      7,
    ]) {
      const r = validateAiSettingPut({ ...ok, api_key });
      expect(r).toEqual({ ok: false, field: "api_key" });
      expect(JSON.stringify(r)).not.toContain("kkkk");
    }
    expect(validateAiSettingPut({ ...ok, api_key: "k".repeat(512) }).ok).toBe(true);
  });
});
