import { describe, expect, it } from "vitest";
import { CURATED_MODELS } from "@/lib/ai-settings";
import {
  validateAiModelsRequest,
  validateAiSettingPut,
  validateAiTestRequest,
} from "./ai-settings";

const CURATED_GEMINI = CURATED_MODELS.gemini[0]!;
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

const BAD_KEYS = [
  "",
  null,
  "k".repeat(19),
  "k".repeat(513),
  `${"k".repeat(12)} ${"k".repeat(12)}`,
  `${KEY}é`,
];

describe("validateAiModelsRequest", () => {
  it("accepts {provider} and {provider, api_key}", () => {
    expect(validateAiModelsRequest({ provider: "gemini" })).toEqual({
      ok: true,
      value: { provider: "gemini" },
    });
    expect(validateAiModelsRequest({ provider: "gemini", api_key: KEY })).toEqual({
      ok: true,
      value: { provider: "gemini", apiKey: KEY },
    });
  });

  it("non-object, array, extra key, missing provider -> body", () => {
    for (const b of [null, "x", [], { provider: "gemini", model: "m" }, { api_key: KEY }]) {
      expect(validateAiModelsRequest(b)).toEqual({ ok: false, field: "body" });
    }
  });

  it("bad provider -> provider; bad api_key -> api_key, never echoed", () => {
    expect(validateAiModelsRequest({ provider: "openai" })).toEqual({
      ok: false,
      field: "provider",
    });
    for (const api_key of BAD_KEYS) {
      const r = validateAiModelsRequest({ provider: "gemini", api_key });
      expect(r).toEqual({ ok: false, field: "api_key" });
    }
  });
});

describe("validateAiTestRequest", () => {
  const good = { provider: "anthropic", model: "claude-sonnet-4-5" };

  it("accepts with and without api_key", () => {
    expect(validateAiTestRequest(good)).toEqual({ ok: true, value: good });
    expect(validateAiTestRequest({ ...good, api_key: KEY })).toEqual({
      ok: true,
      value: { ...good, apiKey: KEY },
    });
  });

  it("model failing AI_MODEL_RE or providerModelId -> model", () => {
    for (const model of ["gemini-2.5-pro", "a/../../x", "Claude-X", "", "a b", 5]) {
      expect(validateAiTestRequest({ ...good, model })).toEqual({ ok: false, field: "model" });
    }
    expect(validateAiTestRequest({ provider: "gemini", model: "models/gemini-2.5-pro" }).ok).toBe(
      true,
    );
  });

  it("extra / missing keys -> body; bad provider -> provider; bad key -> api_key", () => {
    for (const b of [null, [], { provider: "gemini" }, { ...good, extra: 1 }]) {
      expect(validateAiTestRequest(b)).toEqual({ ok: false, field: "body" });
    }
    expect(validateAiTestRequest({ ...good, provider: "x" })).toEqual({
      ok: false,
      field: "provider",
    });
    for (const api_key of BAD_KEYS) {
      expect(validateAiTestRequest({ ...good, api_key })).toEqual({ ok: false, field: "api_key" });
    }
  });
});

describe("keys of the other provider", () => {
  const ANT = "sk-ant-" + "k".repeat(24);
  const GEM = "AIza" + "k".repeat(24);
  it("models and test reject them (api_key), and accept the matching provider", () => {
    expect(validateAiModelsRequest({ provider: "gemini", api_key: ANT })).toEqual({
      ok: false,
      field: "api_key",
    });
    expect(validateAiModelsRequest({ provider: "anthropic", api_key: GEM })).toEqual({
      ok: false,
      field: "api_key",
    });
    const m = "claude-sonnet-4-5";
    expect(validateAiTestRequest({ provider: "anthropic", model: m, api_key: GEM })).toEqual({
      ok: false,
      field: "api_key",
    });
    expect(validateAiModelsRequest({ provider: "anthropic", api_key: ANT }).ok).toBe(true);
    expect(validateAiModelsRequest({ provider: "gemini", api_key: GEM }).ok).toBe(true);
  });
  it("test rejects a Claude key for gemini", () => {
    expect(
      validateAiTestRequest({ provider: "gemini", model: CURATED_GEMINI, api_key: ANT }),
    ).toEqual({ ok: false, field: "api_key" });
  });
});
